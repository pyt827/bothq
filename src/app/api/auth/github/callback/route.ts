import crypto from "node:crypto";
import { PlanTier } from "@prisma/client";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  OAUTH_NEXT_COOKIE,
  OAUTH_STATE_COOKIE,
  sanitizeNextPath,
} from "@/app/api/auth/github/route";
import { getDb } from "@/lib/db";
import {
  exchangeOAuthCodeForToken,
  getAuthenticatedUser,
  listUserInstallations,
} from "@/lib/github-app";
import {
  getGithubAppConfig,
  resolveBaseUrl,
} from "@/lib/github-config";
import { isSecureCookieContext, setSessionCookie } from "@/lib/session";
import {
  syncInstallationAndRepos,
  upsertGithubInstallationRecord,
} from "@/lib/sync";

export const dynamic = "force-dynamic";

function safeStateEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  const baseUrl = resolveBaseUrl(request.headers);
  const config = getGithubAppConfig();
  if (!config) {
    return NextResponse.redirect(new URL("/setup", baseUrl));
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const installationIdParam =
    url.searchParams.get("installation_id")?.trim() ?? "";
  const setupAction = url.searchParams.get("setup_action")?.trim() ?? "";
  const oauthError = url.searchParams.get("error")?.trim() ?? "";

  if (oauthError || !code) {
    return NextResponse.redirect(new URL("/?auth_error=oauth_denied", baseUrl));
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value ?? "";
  const nextPath = sanitizeNextPath(cookieStore.get(OAUTH_NEXT_COOKIE)?.value);

  const isInstallOAuthFlow =
    !state &&
    /^\d+$/.test(installationIdParam) &&
    Boolean(setupAction);

  if (!isInstallOAuthFlow) {
    if (!state || !expectedState || !safeStateEquals(state, expectedState)) {
      return NextResponse.redirect(
        new URL("/?auth_error=invalid_state", baseUrl)
      );
    }
  }

  try {
    const callbackUri = `${baseUrl}/api/auth/github/callback`;
    const userAccessToken = await exchangeOAuthCodeForToken(
      code,
      isInstallOAuthFlow ? undefined : callbackUri,
      config
    );
    const ghUser = await getAuthenticatedUser(userAccessToken);
    const githubId = String(ghUser.id);

    const db = getDb();
    let safeEmail: string | null = ghUser.email?.trim() || null;
    if (safeEmail) {
      const emailOwner = await db.user.findUnique({
        where: { email: safeEmail },
        select: { githubId: true },
      });
      if (emailOwner && emailOwner.githubId !== githubId) {
        safeEmail = null;
      }
    }

    const user = await db.user.upsert({
      where: { githubId },
      create: {
        githubId,
        login: ghUser.login,
        name: ghUser.name ?? null,
        email: safeEmail,
        avatarUrl: ghUser.avatar_url ?? null,
        planTier: PlanTier.FREE,
      },
      update: {
        login: ghUser.login,
        name: ghUser.name ?? null,
        ...(safeEmail ? { email: safeEmail } : {}),
        avatarUrl: ghUser.avatar_url ?? null,
      },
    });

    // Verify and link installations accessible by this authenticated user
    try {
      const userInstallations = await listUserInstallations(userAccessToken);

      if (isInstallOAuthFlow && installationIdParam) {
        const matched = userInstallations.find(
          (inst) => String(inst.id) === installationIdParam
        );
        if (matched) {
          await syncInstallationAndRepos(matched, user.id, {
            syncWorkItems: true,
          });
        }
      } else {
        for (const inst of userInstallations) {
          const existing = await db.githubInstallation.findUnique({
            where: { installationId: BigInt(inst.id) },
            select: { id: true, userId: true },
          });
          if (existing && !existing.userId) {
            await upsertGithubInstallationRecord(inst, user.id);
          }
        }
      }
    } catch {
      // Do not fail login if installation listing hits a transient GitHub error
    }

    const destination = isInstallOAuthFlow ? "/dashboard" : nextPath;
    const response = NextResponse.redirect(new URL(destination, baseUrl));
    const secure = isSecureCookieContext(baseUrl);

    setSessionCookie(
      response,
      {
        userId: user.id,
        githubUserId: githubId,
        login: user.login,
      },
      baseUrl
    );

    response.cookies.set(OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      secure,
    });
    response.cookies.set(OAUTH_NEXT_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      secure,
    });

    return response;
  } catch {
    return NextResponse.redirect(
      new URL("/?auth_error=callback_failed", baseUrl)
    );
  }
}

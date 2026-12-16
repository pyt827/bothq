import crypto from "node:crypto";
import { PlanTier } from "@prisma/client";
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
  GithubApiError,
  listUserInstallations,
} from "@/lib/github-app";
import {
  getGithubAppConfig,
  resolveBaseUrl,
} from "@/lib/github-config";
import {
  isSecureCookieContext,
  readCookieFromHeaders,
  setSessionCookie,
} from "@/lib/session";
import {
  syncInstallationAndRepos,
  upsertGithubInstallationRecord,
} from "@/lib/sync";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
} as const;

export type OAuthCallbackFailureReason =
  | "oauth_denied"
  | "missing_code"
  | "missing_state_param"
  | "missing_cookie"
  | "mismatch"
  | "callback_failed";

function logOAuthFailure(
  reason: OAuthCallbackFailureReason,
  meta?: { hasStateParam?: boolean; hasStateCookie?: boolean; status?: number }
): void {
  console.warn("[auth/github/callback] OAuth callback failed", {
    reason,
    ...(meta ?? {}),
  });
}

function safeStateEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function redirectNoStore(
  target: URL | string,
  clearOAuthCookies?: { baseUrl: string; headers: Headers }
): NextResponse {
  const response = NextResponse.redirect(target, {
    status: 302,
    headers: NO_STORE_HEADERS,
  });
  if (clearOAuthCookies) {
    const secure = isSecureCookieContext(
      clearOAuthCookies.baseUrl,
      clearOAuthCookies.headers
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
  }
  return response;
}

export async function GET(request: Request) {
  const baseUrl = resolveBaseUrl(request.headers);
  const config = getGithubAppConfig();
  if (!config) {
    return redirectNoStore(new URL("/setup", baseUrl));
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const state = url.searchParams.get("state")?.trim() ?? "";
  const installationIdParam =
    url.searchParams.get("installation_id")?.trim() ?? "";
  const setupAction = url.searchParams.get("setup_action")?.trim() ?? "";
  const oauthError = url.searchParams.get("error")?.trim() ?? "";

  if (oauthError) {
    logOAuthFailure("oauth_denied");
    return redirectNoStore(new URL("/?auth_error=oauth_denied", baseUrl), {
      baseUrl,
      headers: request.headers,
    });
  }

  if (!code) {
    logOAuthFailure("missing_code");
    return redirectNoStore(new URL("/?auth_error=missing_code", baseUrl), {
      baseUrl,
      headers: request.headers,
    });
  }

  const expectedState =
    readCookieFromHeaders(request.headers, OAUTH_STATE_COOKIE)?.trim() ?? "";
  const nextPath = sanitizeNextPath(
    readCookieFromHeaders(request.headers, OAUTH_NEXT_COOKIE)
  );

  const isInstallOAuthFlow =
    !state && /^\d+$/.test(installationIdParam) && Boolean(setupAction);

  if (!isInstallOAuthFlow) {
    if (!state) {
      logOAuthFailure("missing_state_param", {
        hasStateParam: false,
        hasStateCookie: Boolean(expectedState),
      });
      return redirectNoStore(new URL("/?auth_error=invalid_state", baseUrl));
    }

    if (!expectedState) {
      logOAuthFailure("missing_cookie", {
        hasStateParam: true,
        hasStateCookie: false,
      });
      return redirectNoStore(new URL("/?auth_error=invalid_state", baseUrl));
    }

    if (!safeStateEquals(state, expectedState)) {
      logOAuthFailure("mismatch", {
        hasStateParam: true,
        hasStateCookie: true,
      });
      return redirectNoStore(new URL("/?auth_error=invalid_state", baseUrl), {
        baseUrl,
        headers: request.headers,
      });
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
    const response = redirectNoStore(new URL(destination, baseUrl), {
      baseUrl,
      headers: request.headers,
    });

    setSessionCookie(
      response,
      {
        userId: user.id,
        githubUserId: githubId,
        login: user.login,
      },
      baseUrl,
      request.headers
    );

    return response;
  } catch (error) {
    logOAuthFailure("callback_failed", {
      status: error instanceof GithubApiError ? error.status : undefined,
    });
    return redirectNoStore(new URL("/?auth_error=callback_failed", baseUrl), {
      baseUrl,
      headers: request.headers,
    });
  }
}

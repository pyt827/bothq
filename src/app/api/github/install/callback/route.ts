import { NextResponse } from "next/server";
import {
  isGithubAppConfigured,
  resolveBaseUrl,
} from "@/lib/github-config";
import { getCurrentUser } from "@/lib/session";
import {
  syncInstallationAndRepos,
  verifyUserAccessToInstallation,
} from "@/lib/sync";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export async function GET(request: Request) {
  const baseUrl = resolveBaseUrl(request.headers);
  if (!isGithubAppConfigured()) {
    return NextResponse.redirect(new URL("/setup", baseUrl), {
      status: 302,
      headers: NO_STORE_HEADERS,
    });
  }

  const url = new URL(request.url);
  const installationIdParam =
    url.searchParams.get("installation_id")?.trim() ?? "";
  const setupAction = url.searchParams.get("setup_action")?.trim() ?? "";

  const user = await getCurrentUser();
  if (!user) {
    const returnTarget = `${url.pathname}${url.search}`;
    const loginUrl = new URL("/api/auth/github", baseUrl);
    loginUrl.searchParams.set("next", returnTarget);
    return NextResponse.redirect(loginUrl, {
      status: 302,
      headers: NO_STORE_HEADERS,
    });
  }

  if (setupAction === "request") {
    return NextResponse.redirect(new URL("/dashboard?install=pending", baseUrl), {
      status: 302,
      headers: NO_STORE_HEADERS,
    });
  }

  if (!/^\d+$/.test(installationIdParam)) {
    return NextResponse.redirect(
      new URL("/dashboard?error=invalid_installation", baseUrl),
      { status: 302, headers: NO_STORE_HEADERS }
    );
  }

  const access = await verifyUserAccessToInstallation(
    installationIdParam,
    user
  );

  if (!access.allowed || !access.installation) {
    return NextResponse.redirect(
      new URL("/dashboard?error=installation_forbidden", baseUrl),
      { status: 302, headers: NO_STORE_HEADERS }
    );
  }

  try {
    await syncInstallationAndRepos(access.installation, user.id, {
      syncWorkItems: true,
    });
    return NextResponse.redirect(new URL("/dashboard?synced=1", baseUrl), {
      status: 302,
      headers: NO_STORE_HEADERS,
    });
  } catch {
    return NextResponse.redirect(
      new URL("/dashboard?error=sync_failed", baseUrl),
      { status: 302, headers: NO_STORE_HEADERS }
    );
  }
}

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  getGithubAppConfig,
  resolveBaseUrl,
} from "@/lib/github-config";
import { isSecureCookieContext } from "@/lib/session";

export const dynamic = "force-dynamic";

export const OAUTH_STATE_COOKIE = "bothq_oauth_state";
export const OAUTH_NEXT_COOKIE = "bothq_oauth_next";
export const OAUTH_COOKIE_MAX_AGE_SECONDS = 900;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
} as const;

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/dashboard";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\")
  ) {
    return "/dashboard";
  }
  return trimmed;
}

function isPrefetchRequest(headers: Pick<Headers, "get">): boolean {
  if (headers.get("next-router-prefetch") === "1") return true;
  if (headers.get("rsc") === "1") return true;
  const purpose = headers.get("purpose")?.toLowerCase() ?? "";
  const secPurpose = headers.get("sec-purpose")?.toLowerCase() ?? "";
  return purpose.includes("prefetch") || secPurpose.includes("prefetch");
}

export async function GET(request: Request) {
  // Never mint/overwrite OAuth state cookies during speculative or Next.js RSC prefetches
  if (isPrefetchRequest(request.headers)) {
    return new NextResponse(null, {
      status: 204,
      headers: NO_STORE_HEADERS,
    });
  }

  const baseUrl = resolveBaseUrl(request.headers);
  const config = getGithubAppConfig();
  if (!config) {
    return NextResponse.redirect(new URL("/setup", baseUrl), {
      status: 302,
      headers: NO_STORE_HEADERS,
    });
  }

  const url = new URL(request.url);
  const safeNext = sanitizeNextPath(url.searchParams.get("next"));
  const promptParam = url.searchParams.get("prompt")?.trim();
  const switchParam = url.searchParams.get("switch")?.trim().toLowerCase();
  const shouldSelectAccount =
    promptParam === "select_account" ||
    switchParam === "1" ||
    switchParam === "true";

  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = `${baseUrl}/api/auth/github/callback`;

  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", config.clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("state", state);
  if (shouldSelectAccount) {
    authorizeUrl.searchParams.set("prompt", "select_account");
  }

  const response = NextResponse.redirect(authorizeUrl.toString(), {
    status: 302,
    headers: NO_STORE_HEADERS,
  });
  const secure = isSecureCookieContext(baseUrl, request.headers);

  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
    secure,
  });

  response.cookies.set(OAUTH_NEXT_COOKIE, safeNext, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
    secure,
  });

  return response;
}

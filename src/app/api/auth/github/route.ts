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

export async function GET(request: Request) {
  const baseUrl = resolveBaseUrl(request.headers);
  const config = getGithubAppConfig();
  if (!config) {
    return NextResponse.redirect(new URL("/setup", baseUrl));
  }

  const url = new URL(request.url);
  const safeNext = sanitizeNextPath(url.searchParams.get("next"));
  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = `${baseUrl}/api/auth/github/callback`;

  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", config.clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl.toString());
  const secure = isSecureCookieContext(baseUrl);

  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure,
  });

  response.cookies.set(OAUTH_NEXT_COOKIE, safeNext, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure,
  });

  return response;
}

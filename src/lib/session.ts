import crypto from "node:crypto";
import type { User } from "@prisma/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import { getDb, getRuntimeDatabaseUrl } from "@/lib/db";
import { getGithubAppConfig, resolveBaseUrl } from "@/lib/github-config";

export const SESSION_COOKIE_NAME = "bothq_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  userId: string;
  githubUserId: string;
  login: string;
  exp: number;
}

export function signSessionToken(
  payload: SessionPayload,
  secret: string
): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): SessionPayload | null {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const receivedBuf = Buffer.from(receivedSig, "utf8");
  if (expectedBuf.length !== receivedBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, receivedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as Partial<SessionPayload>;

    if (
      typeof parsed.userId !== "string" ||
      typeof parsed.githubUserId !== "string" ||
      typeof parsed.login !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (parsed.exp <= nowSec) {
      return null;
    }

    return {
      userId: parsed.userId,
      githubUserId: parsed.githubUserId,
      login: parsed.login,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function isSecureCookieContext(
  baseUrl?: string,
  requestHeaders?: Pick<Headers, "get"> | null
): boolean {
  const forwardedProto = requestHeaders
    ?.get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "https") return true;
  if (baseUrl) {
    return baseUrl.startsWith("https://");
  }
  return process.env.NODE_ENV === "production";
}

export function readCookieFromHeaders(
  headers: Pick<Headers, "get"> | null | undefined,
  name: string
): string | undefined {
  const cookieHeader = headers?.get("cookie");
  if (!cookieHeader) return undefined;

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key !== name) continue;
    const rawValue = pair.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return undefined;
}

export function setSessionCookie(
  response: NextResponse,
  identity: Omit<SessionPayload, "exp">,
  baseUrl?: string,
  requestHeaders?: Pick<Headers, "get"> | null
): void {
  const config = getGithubAppConfig();
  if (!config) {
    throw new Error("Cannot issue session cookie: GitHub App is unconfigured.");
  }

  const payload: SessionPayload = {
    ...identity,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const token = signSessionToken(payload, config.sessionSecret);

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: isSecureCookieContext(baseUrl, requestHeaders),
  });
}

export function clearSessionCookie(
  response: NextResponse,
  baseUrl?: string,
  requestHeaders?: Pick<Headers, "get"> | null
): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: isSecureCookieContext(baseUrl, requestHeaders),
  });
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const config = getGithubAppConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(rawToken, config.sessionSecret);
}

export async function getCurrentUser(): Promise<User | null> {
  if (!getRuntimeDatabaseUrl()) return null;

  const session = await getCurrentSession();
  if (!session) return null;

  try {
    const db = getDb();
    return await db.user.findUnique({
      where: { id: session.userId },
    });
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }
  return user;
}

export function isSameOriginRequest(request: Request): boolean {
  const expectedBase = resolveBaseUrl(request.headers);
  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(expectedBase).origin;
  } catch {
    return false;
  }

  const allowedOrigins = new Set<string>([expectedOrigin]);
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (host) {
    const cleanHost = host.split(",")[0].trim();
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ||
      new URL(expectedBase).protocol.replace(":", "");
    allowedOrigins.add(`${proto}://${cleanHost}`);
  }

  const originHeader = request.headers.get("origin");
  if (originHeader) {
    return allowedOrigins.has(originHeader.trim());
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      return allowedOrigins.has(new URL(refererHeader).origin);
    } catch {
      return false;
    }
  }

  return false;
}

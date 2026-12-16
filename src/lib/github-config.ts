import type { EnvRecord } from "@/lib/db";

const PLACEHOLDER_PATTERN = /placeholder|changeme|your_/i;

export interface GithubAppConfig {
  appId: string;
  appSlug: string;
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  sessionSecret: string;
  privateKeyPem: string;
}

export function isRealEnvValue(value: string | undefined | null): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (PLACEHOLDER_PATTERN.test(trimmed)) return false;
  return true;
}

export function decodePrivateKeyPem(env: EnvRecord = process.env): string | null {
  const base64Key = env.GITHUB_APP_PRIVATE_KEY_BASE64;
  if (isRealEnvValue(base64Key)) {
    try {
      const decoded = Buffer.from(base64Key.trim(), "base64").toString("utf8").trim();
      if (isRealEnvValue(decoded) && decoded.includes("PRIVATE KEY")) {
        return decoded;
      }
      // Accept any non-placeholder decoded string for testing or PKCS key formats
      if (isRealEnvValue(decoded) && decoded.length >= 32) {
        return decoded;
      }
    } catch {
      return null;
    }
  }

  const rawKey = env.GITHUB_APP_PRIVATE_KEY;
  if (isRealEnvValue(rawKey)) {
    return rawKey.trim().replace(/\\n/g, "\n");
  }

  return null;
}

export function getGithubAppConfig(
  env: EnvRecord = process.env
): GithubAppConfig | null {
  const appId = env.GITHUB_APP_ID;
  const appSlug = env.GITHUB_APP_SLUG;
  const clientId = env.GITHUB_APP_CLIENT_ID;
  const clientSecret = env.GITHUB_APP_CLIENT_SECRET;
  const webhookSecret = env.GITHUB_WEBHOOK_SECRET;
  const sessionSecret = env.SESSION_SECRET;
  const privateKeyPem = decodePrivateKeyPem(env);

  if (
    !isRealEnvValue(appId) ||
    !isRealEnvValue(appSlug) ||
    !isRealEnvValue(clientId) ||
    !isRealEnvValue(clientSecret) ||
    !isRealEnvValue(webhookSecret) ||
    !isRealEnvValue(sessionSecret) ||
    !privateKeyPem
  ) {
    return null;
  }

  return {
    appId: appId.trim(),
    appSlug: appSlug.trim(),
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
    webhookSecret: webhookSecret.trim(),
    sessionSecret: sessionSecret.trim(),
    privateKeyPem,
  };
}

export function isGithubAppConfigured(env: EnvRecord = process.env): boolean {
  return getGithubAppConfig(env) !== null;
}

export function getMissingGithubConfigKeys(
  env: EnvRecord = process.env
): string[] {
  const missing: string[] = [];
  if (!isRealEnvValue(env.GITHUB_APP_ID)) missing.push("GITHUB_APP_ID");
  if (!isRealEnvValue(env.GITHUB_APP_SLUG)) missing.push("GITHUB_APP_SLUG");
  if (!isRealEnvValue(env.GITHUB_APP_CLIENT_ID)) missing.push("GITHUB_APP_CLIENT_ID");
  if (!isRealEnvValue(env.GITHUB_APP_CLIENT_SECRET)) {
    missing.push("GITHUB_APP_CLIENT_SECRET");
  }
  if (!isRealEnvValue(env.GITHUB_WEBHOOK_SECRET)) {
    missing.push("GITHUB_WEBHOOK_SECRET");
  }
  if (!decodePrivateKeyPem(env)) {
    missing.push("GITHUB_APP_PRIVATE_KEY_BASE64");
  }
  if (!isRealEnvValue(env.SESSION_SECRET)) missing.push("SESSION_SECRET");
  return missing;
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function isValidHttpUrl(raw: string | undefined | null): raw is string {
  if (!isRealEnvValue(raw)) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function resolveBaseUrl(
  requestHeaders?: Pick<Headers, "get"> | null,
  env: EnvRecord = process.env
): string {
  if (isValidHttpUrl(env.APP_URL)) {
    return normalizeUrl(env.APP_URL);
  }

  if (requestHeaders) {
    const rawHost =
      requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
    if (rawHost && rawHost.trim()) {
      const host = rawHost.split(",")[0].trim();
      const rawProto = requestHeaders.get("x-forwarded-proto");
      const isLocal =
        host.startsWith("localhost") ||
        host.startsWith("127.0.0.1") ||
        host.startsWith("[::1]");
      const proto = rawProto
        ? rawProto.split(",")[0].trim()
        : isLocal
          ? "http"
          : "https";
      return normalizeUrl(`${proto}://${host}`);
    }
  }

  if (isValidHttpUrl(env.NEXT_PUBLIC_APP_URL)) {
    return normalizeUrl(env.NEXT_PUBLIC_APP_URL);
  }

  return "http://localhost:3000";
}

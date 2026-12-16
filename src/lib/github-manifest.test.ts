import { describe, expect, it } from "vitest";
import {
  getGithubAppConfig,
  isGithubAppConfigured,
  resolveBaseUrl,
} from "@/lib/github-config";
import {
  buildGithubAppManifest,
  DEFAULT_MANIFEST_APP_NAME,
} from "@/lib/github-manifest";

describe("buildGithubAppManifest", () => {
  it("generates a compliant GitHub App manifest with 10 minimal scopes and zero secrets access", () => {
    const manifest = buildGithubAppManifest("https://bothq.dev/", "BotHQ Cloud");

    expect(manifest.name).toBe("BotHQ Cloud");
    expect(manifest.url).toBe("https://bothq.dev");
    expect(manifest.hook_attributes).toEqual({
      url: "https://bothq.dev/api/webhooks/github",
      active: true,
    });
    expect(manifest.redirect_url).toBe("https://bothq.dev/setup/callback");
    expect(manifest.callback_urls).toEqual([
      "https://bothq.dev/api/auth/github/callback",
    ]);
    expect(manifest.setup_url).toBe(
      "https://bothq.dev/api/github/install/callback"
    );
    expect(manifest.setup_on_update).toBe(true);
    expect(manifest.request_oauth_on_install).toBe(true);
    expect(manifest.public).toBe(true);

    // Exactly 10 minimal permissions and strictly NO secrets access
    const permissionKeys = Object.keys(manifest.default_permissions);
    expect(permissionKeys).toHaveLength(10);
    expect("secrets" in manifest.default_permissions).toBe(false);
    expect(manifest.default_permissions).toEqual({
      actions: "read",
      actions_variables: "write",
      administration: "read",
      checks: "read",
      contents: "write",
      issues: "write",
      metadata: "read",
      pull_requests: "write",
      statuses: "read",
      workflows: "write",
    });

    // Exactly 5 subscribed events
    expect(manifest.default_events).toEqual([
      "issues",
      "issue_comment",
      "pull_request",
      "pull_request_review",
      "workflow_run",
    ]);
  });

  it("falls back to default app name when custom name is blank", () => {
    const manifest = buildGithubAppManifest("https://example.com", "   ");
    expect(manifest.name).toBe(DEFAULT_MANIFEST_APP_NAME);
  });
});

describe("GitHub App config placeholder guard", () => {
  const samplePem =
    "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAtestkeymaterial1234567890\n-----END RSA PRIVATE KEY-----";
  const sampleBase64Pem = Buffer.from(samplePem, "utf8").toString("base64");

  const validEnv = {
    GITHUB_APP_ID: "123456",
    GITHUB_APP_SLUG: "bothq-cloud",
    GITHUB_APP_CLIENT_ID: "Iv23li1234567890abcd",
    GITHUB_APP_CLIENT_SECRET: "real_client_secret_value",
    GITHUB_WEBHOOK_SECRET: "real_webhook_secret_value",
    GITHUB_APP_PRIVATE_KEY_BASE64: sampleBase64Pem,
    SESSION_SECRET: "a".repeat(64),
  };

  it("accepts complete non-placeholder configuration and decodes Base64 PEM", () => {
    expect(isGithubAppConfigured(validEnv)).toBe(true);
    const cfg = getGithubAppConfig(validEnv);
    expect(cfg?.appId).toBe("123456");
    expect(cfg?.appSlug).toBe("bothq-cloud");
    expect(cfg?.privateKeyPem).toBe(samplePem);
  });

  it("rejects empty or placeholder / changeme / your_ values", () => {
    expect(isGithubAppConfigured({})).toBe(false);
    expect(
      isGithubAppConfigured({
        ...validEnv,
        GITHUB_APP_CLIENT_SECRET: "your_client_secret",
      })
    ).toBe(false);
    expect(
      isGithubAppConfigured({
        ...validEnv,
        SESSION_SECRET: "changeme-in-prod",
      })
    ).toBe(false);
    expect(
      isGithubAppConfigured({
        ...validEnv,
        GITHUB_WEBHOOK_SECRET: "placeholder-secret",
      })
    ).toBe(false);
  });

  it("supports raw GITHUB_APP_PRIVATE_KEY with literal newline escapes", () => {
    const rawKeyEnv = {
      ...validEnv,
      GITHUB_APP_PRIVATE_KEY_BASE64: "",
      GITHUB_APP_PRIVATE_KEY: samplePem.replace(/\n/g, "\\n"),
    };
    const cfg = getGithubAppConfig(rawKeyEnv);
    expect(cfg?.privateKeyPem).toBe(samplePem);
  });

  it("resolves baseUrl preferring valid APP_URL over forwarded headers", () => {
    const hdrs = new Headers({
      "x-forwarded-proto": "https",
      host: "bothq.dev",
    });
    expect(resolveBaseUrl(hdrs, { APP_URL: "https://custom.bothq.dev/" })).toBe(
      "https://custom.bothq.dev"
    );
    expect(resolveBaseUrl(hdrs, { APP_URL: "https://your_domain.com" })).toBe(
      "https://bothq.dev"
    );
  });
});

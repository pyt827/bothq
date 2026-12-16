import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as startGithubAuth } from "@/app/api/auth/github/route";
import { GET as githubAuthCallback } from "@/app/api/auth/github/callback/route";
import { isSecureCookieContext, SESSION_COOKIE_NAME } from "@/lib/session";

const {
  mockExchangeOAuthCodeForToken,
  mockGetAuthenticatedUser,
  mockListUserInstallations,
  mockFindUniqueUser,
  mockUpsertUser,
} = vi.hoisted(() => ({
  mockExchangeOAuthCodeForToken: vi.fn(),
  mockGetAuthenticatedUser: vi.fn(),
  mockListUserInstallations: vi.fn(),
  mockFindUniqueUser: vi.fn(),
  mockUpsertUser: vi.fn(),
}));

vi.mock("@/lib/github-app", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/github-app")>();
  return {
    ...actual,
    exchangeOAuthCodeForToken: mockExchangeOAuthCodeForToken,
    getAuthenticatedUser: mockGetAuthenticatedUser,
    listUserInstallations: mockListUserInstallations,
  };
});

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    getDb: () => ({
      user: {
        findUnique: mockFindUniqueUser,
        upsert: mockUpsertUser,
      },
      githubInstallation: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    }),
  };
});

const SAMPLE_PEM =
  "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAtestkeymaterial1234567890\n-----END RSA PRIVATE KEY-----";
const SAMPLE_PEM_B64 = Buffer.from(SAMPLE_PEM, "utf8").toString("base64");

function getSetCookieHeaders(response: Response): string[] {
  const headersWithGetSetCookie = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof headersWithGetSetCookie.getSetCookie === "function") {
    return headersWithGetSetCookie.getSetCookie();
  }
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}

describe("GitHub OAuth start & callback routes", () => {
  const envKeys = [
    "APP_URL",
    "GITHUB_APP_ID",
    "GITHUB_APP_SLUG",
    "GITHUB_APP_CLIENT_ID",
    "GITHUB_APP_CLIENT_SECRET",
    "GITHUB_WEBHOOK_SECRET",
    "GITHUB_APP_PRIVATE_KEY_BASE64",
    "SESSION_SECRET",
  ] as const;

  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
    }
    process.env.APP_URL = "https://bothq.dev";
    process.env.GITHUB_APP_ID = "123456";
    process.env.GITHUB_APP_SLUG = "bothq-cloud";
    process.env.GITHUB_APP_CLIENT_ID = "Iv23liTestClientId123";
    process.env.GITHUB_APP_CLIENT_SECRET = "real_client_secret_test_123";
    process.env.GITHUB_WEBHOOK_SECRET = "real_webhook_secret_test_123";
    process.env.GITHUB_APP_PRIVATE_KEY_BASE64 = SAMPLE_PEM_B64;
    process.env.SESSION_SECRET = "f".repeat(64);

    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    vi.restoreAllMocks();
  });

  it("sets no-store, Secure HttpOnly SameSite=lax 900s state cookie matching Location state on GET /api/auth/github", async () => {
    const request = new Request("https://bothq.dev/api/auth/github?next=/signals", {
      headers: {
        host: "bothq.dev",
        "x-forwarded-proto": "https",
      },
    });

    const response = await startGithubAuth(request);

    expect(response.status).toBe(302);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");

    const location = response.headers.get("location");
    expect(location).toBeTruthy();
    const redirectUrl = new URL(location!);
    expect(redirectUrl.origin).toBe("https://github.com");
    expect(redirectUrl.pathname).toBe("/login/oauth/authorize");
    expect(redirectUrl.searchParams.get("client_id")).toBe("Iv23liTestClientId123");
    expect(redirectUrl.searchParams.get("redirect_uri")).toBe(
      "https://bothq.dev/api/auth/github/callback"
    );

    const stateParam = redirectUrl.searchParams.get("state");
    expect(stateParam).toMatch(/^[a-f0-9]{48}$/);

    const setCookies = getSetCookieHeaders(response);
    const stateCookie = setCookies.find((c) =>
      c.startsWith("bothq_oauth_state=")
    );
    const nextCookie = setCookies.find((c) => c.startsWith("bothq_oauth_next="));

    expect(stateCookie).toBeDefined();
    expect(stateCookie).toContain(`bothq_oauth_state=${stateParam}`);
    expect(stateCookie).toContain("HttpOnly");
    expect(stateCookie).toContain("Path=/");
    expect(stateCookie).toContain("Max-Age=900");
    expect(stateCookie).toContain("Secure");
    expect(stateCookie?.toLowerCase()).toContain("samesite=lax");

    expect(nextCookie).toBeDefined();
    expect(nextCookie).toContain("bothq_oauth_next=%2Fsignals");
    expect(nextCookie).toContain("Max-Age=900");
  });

  it("forwards prompt=select_account to GitHub OAuth when prompt=select_account or switch=1 is passed", async () => {
    const promptRes = await startGithubAuth(
      new Request("https://bothq.dev/api/auth/github?prompt=select_account", {
        headers: {
          host: "bothq.dev",
          "x-forwarded-proto": "https",
        },
      })
    );
    const promptUrl = new URL(promptRes.headers.get("location")!);
    expect(promptUrl.searchParams.get("prompt")).toBe("select_account");

    const switchRes = await startGithubAuth(
      new Request("https://bothq.dev/api/auth/github?switch=1", {
        headers: {
          host: "bothq.dev",
          "x-forwarded-proto": "https",
        },
      })
    );
    const switchUrl = new URL(switchRes.headers.get("location")!);
    expect(switchUrl.searchParams.get("prompt")).toBe("select_account");
  });

  it("ignores Next.js RSC/Link prefetch requests without setting or overwriting state cookies", async () => {
    const prefetchRequest = new Request("https://bothq.dev/api/auth/github", {
      headers: {
        host: "bothq.dev",
        "x-forwarded-proto": "https",
        rsc: "1",
        "next-router-prefetch": "1",
      },
    });

    const response = await startGithubAuth(prefetchRequest);
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(getSetCookieHeaders(response)).toHaveLength(0);
  });

  it("redirects /api/auth/github to /setup with no-store when GitHub App is unconfigured", async () => {
    delete process.env.GITHUB_APP_ID;

    const response = await startGithubAuth(
      new Request("https://bothq.dev/api/auth/github")
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://bothq.dev/setup");
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
  });

  it("rejects callback with missing state cookie and logs only safe diagnostic reason", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const request = new Request(
      "https://bothq.dev/api/auth/github/callback?code=gh_code_1&state=secret_state_value_abc",
      {
        headers: {
          host: "bothq.dev",
          "x-forwarded-proto": "https",
        },
      }
    );

    const response = await githubAuthCallback(request);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://bothq.dev/?auth_error=invalid_state"
    );
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");

    expect(warnSpy).toHaveBeenCalledWith(
      "[auth/github/callback] OAuth callback failed",
      expect.objectContaining({
        reason: "missing_cookie",
        hasStateParam: true,
        hasStateCookie: false,
      })
    );
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(
      "secret_state_value_abc"
    );
  });

  it("rejects callback with mismatched state cookie and logs only mismatch reason", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const request = new Request(
      "https://bothq.dev/api/auth/github/callback?code=gh_code_2&state=state_from_query_111",
      {
        headers: {
          host: "bothq.dev",
          "x-forwarded-proto": "https",
          cookie: "bothq_oauth_state=state_from_cookie_222",
        },
      }
    );

    const response = await githubAuthCallback(request);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://bothq.dev/?auth_error=invalid_state"
    );
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");

    expect(warnSpy).toHaveBeenCalledWith(
      "[auth/github/callback] OAuth callback failed",
      expect.objectContaining({
        reason: "mismatch",
        hasStateParam: true,
        hasStateCookie: true,
      })
    );
    const serializedLogs = JSON.stringify(warnSpy.mock.calls);
    expect(serializedLogs).not.toContain("state_from_query_111");
    expect(serializedLogs).not.toContain("state_from_cookie_222");
  });

  it("completes end-to-end state verification from /api/auth/github to /api/auth/github/callback and issues session cookie", async () => {
    const startResponse = await startGithubAuth(
      new Request("https://bothq.dev/api/auth/github?next=/signals", {
        headers: {
          host: "bothq.dev",
          "x-forwarded-proto": "https",
        },
      })
    );

    const authorizeUrl = new URL(startResponse.headers.get("location")!);
    const state = authorizeUrl.searchParams.get("state")!;
    const cookieHeader = getSetCookieHeaders(startResponse)
      .map((line) => line.split(";")[0])
      .join("; ");

    mockExchangeOAuthCodeForToken.mockResolvedValue("ghu_test_token");
    mockGetAuthenticatedUser.mockResolvedValue({
      id: 4242,
      login: "pyt827",
      name: "BotHQ Maintainer",
      email: "owner@bothq.dev",
      avatar_url: "https://avatars.githubusercontent.com/u/4242",
    });
    mockFindUniqueUser.mockResolvedValue(null);
    mockUpsertUser.mockResolvedValue({
      id: "user_cuid_4242",
      githubId: "4242",
      login: "pyt827",
      planTier: "FREE",
    });
    mockListUserInstallations.mockResolvedValue([]);

    const callbackResponse = await githubAuthCallback(
      new Request(
        `https://bothq.dev/api/auth/github/callback?code=valid_code&state=${state}`,
        {
          headers: {
            host: "bothq.dev",
            "x-forwarded-proto": "https",
            cookie: cookieHeader,
          },
        }
      )
    );

    expect(callbackResponse.status).toBe(302);
    expect(callbackResponse.headers.get("location")).toBe(
      "https://bothq.dev/signals"
    );
    expect(callbackResponse.headers.get("cache-control")).toBe(
      "no-store, max-age=0"
    );

    const callbackCookies = getSetCookieHeaders(callbackResponse);
    const sessionCookie = callbackCookies.find((c) =>
      c.startsWith(`${SESSION_COOKIE_NAME}=`)
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("Secure");
    expect(sessionCookie?.toLowerCase()).toContain("samesite=lax");

    const clearedState = callbackCookies.find((c) =>
      c.startsWith("bothq_oauth_state=")
    );
    expect(clearedState).toContain("Max-Age=0");
  });

  it("detects Secure cookie context accurately for Cloudflare/Cloud Run vs local HTTP", () => {
    expect(
      isSecureCookieContext(
        "http://0.0.0.0:8080",
        new Headers({ "x-forwarded-proto": "https" })
      )
    ).toBe(true);
    expect(
      isSecureCookieContext(
        "https://bothq.dev",
        new Headers({ "x-forwarded-proto": "http" })
      )
    ).toBe(true);
    expect(
      isSecureCookieContext("http://localhost:3000", new Headers())
    ).toBe(false);
  });
});

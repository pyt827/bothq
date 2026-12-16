import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "@/lib/session";
import {
  computeGithubWebhookSignature,
  extractAgentRoundFromComment,
  verifyGithubWebhookSignature,
} from "@/lib/webhook";

describe("verifyGithubWebhookSignature", () => {
  const secret = "whsec_test_9f8e7d6c5b4a3210";
  const payload = JSON.stringify({
    action: "opened",
    issue: { number: 42, title: "Test issue" },
  });

  it("accepts a valid sha256 HMAC signature", () => {
    const sig = computeGithubWebhookSignature(payload, secret);
    expect(sig.startsWith("sha256=")).toBe(true);
    expect(verifyGithubWebhookSignature(payload, sig, secret)).toBe(true);
  });

  it("rejects tampered payloads and tampered signatures", () => {
    const validSig = computeGithubWebhookSignature(payload, secret);

    // Tampered body
    expect(
      verifyGithubWebhookSignature(`${payload} `, validSig, secret)
    ).toBe(false);

    // Tampered signature hex (same length)
    const flipped =
      validSig.slice(0, -1) + (validSig.endsWith("a") ? "b" : "a");
    expect(verifyGithubWebhookSignature(payload, flipped, secret)).toBe(false);

    // Wrong secret
    expect(
      verifyGithubWebhookSignature(payload, validSig, "wrong_secret")
    ).toBe(false);
  });

  it("rejects missing, malformed, or wrong-length signatures safely", () => {
    expect(verifyGithubWebhookSignature(payload, null, secret)).toBe(false);
    expect(verifyGithubWebhookSignature(payload, undefined, secret)).toBe(false);
    expect(verifyGithubWebhookSignature(payload, "", secret)).toBe(false);
    expect(verifyGithubWebhookSignature(payload, "sha1=deadbeef", secret)).toBe(
      false
    );
    expect(
      verifyGithubWebhookSignature(payload, "sha256=not-valid-hex", secret)
    ).toBe(false);
    expect(verifyGithubWebhookSignature(payload, "sha256=abcd", secret)).toBe(
      false
    );
    expect(
      verifyGithubWebhookSignature(
        payload,
        computeGithubWebhookSignature(payload, secret),
        ""
      )
    ).toBe(false);
  });

  it("extracts agent round markers from comments", () => {
    expect(
      extractAgentRoundFromComment("<!-- bothq-agent-round:2 -->\nDone")
    ).toBe(2);
    expect(extractAgentRoundFromComment("regular comment")).toBe(0);
  });
});

describe("session HMAC token signing", () => {
  const secret = "session_secret_test_value_1234567890";

  it("verifies valid tokens and rejects tampered or expired tokens", () => {
    const nowSec = 1_800_000_000;
    const token = signSessionToken(
      {
        userId: "user_1",
        githubUserId: "999",
        login: "pyt827",
        exp: nowSec + 3600,
      },
      secret
    );

    expect(verifySessionToken(token, secret, nowSec)).toEqual({
      userId: "user_1",
      githubUserId: "999",
      login: "pyt827",
      exp: nowSec + 3600,
    });

    // Expired
    expect(verifySessionToken(token, secret, nowSec + 7200)).toBeNull();

    // Tampered
    expect(verifySessionToken(`${token}x`, secret, nowSec)).toBeNull();
  });
});

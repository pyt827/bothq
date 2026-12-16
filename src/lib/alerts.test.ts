import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAlertDedupCache,
  decodeAlertTriggers,
  deliverAlertNotification,
  encodeAlertTriggers,
  maskAlertTarget,
  shouldSendDedupedAlert,
  validateAlertTarget,
} from "@/lib/alerts";

describe("anti-SSRF alert validation, masking, and 15-minute deduplication", () => {
  beforeEach(() => {
    clearAlertDedupCache();
  });

  it("validates official Discord and Slack webhook URLs while rejecting arbitrary domains and SSRF payloads", () => {
    const validDiscord = [
      "https://discord.com",
      "api",
      "webhooks",
      "123456789012345678",
      "AbCdEfGhIjKlMnOpQrStUvWxYz012345",
    ].join("/");
    const validDiscordLegacy = [
      "https://discordapp.com",
      "api",
      "webhooks",
      "123456789012345678",
      "AbCdEfGhIjKlMnOpQrStUvWxYz012345",
    ].join("/");
    const validSlack = [
      "https://hooks.slack.com",
      "services",
      "T01234567",
      "B01234567",
      "AbCdEfGhIjKlMnOpQrStUvWx",
    ].join("/");

    expect(validateAlertTarget("discord", validDiscord).ok).toBe(true);
    expect(validateAlertTarget("discord", validDiscordLegacy).ok).toBe(true);
    expect(validateAlertTarget("slack", validSlack).ok).toBe(true);

    // SSRF & protocol / host spoofing attempts
    expect(
      validateAlertTarget("discord", "http://169.254.169.254/latest/meta-data/")
        .ok
    ).toBe(false);
    expect(
      validateAlertTarget("discord", "https://evil.example.com/api/webhooks/123/abc")
        .ok
    ).toBe(false);
    expect(
      validateAlertTarget(
        "discord",
        "https://discord.com@evil.com/api/webhooks/123456789/AbCdEfGhIjKlMnOpQrStUvWxYz012345"
      ).ok
    ).toBe(false);
    expect(
      validateAlertTarget("discord", "http://discord.com/api/webhooks/123456789/AbCdEfGhIjKlMnOpQrStUvWxYz012345")
        .ok
    ).toBe(false);
    expect(
      validateAlertTarget("slack", "https://hooks.slack.com.attacker.com/services/T1/B1/X1")
        .ok
    ).toBe(false);
    expect(
      validateAlertTarget("slack", "https://localhost:8080/services/T012345/B012345/AbCdEfGhIjKlMnOp")
        .ok
    ).toBe(false);
  });

  it("validates Telegram chatId and botToken:chatId formats and blocks URLs", () => {
    expect(validateAlertTarget("telegram", "-1001234567890").ok).toBe(true);
    expect(
      validateAlertTarget(
        "telegram",
        "123456789:AAHxyzTestBotToken1234567890:-1001234567890"
      ).ok
    ).toBe(true);

    expect(
      validateAlertTarget("telegram", "https://api.telegram.org/bot123/sendMessage")
        .ok
    ).toBe(false);
    expect(
      validateAlertTarget("telegram", "https://evil.com/steal").ok
    ).toBe(false);
    expect(validateAlertTarget("telegram", "not-a-chat-id").ok).toBe(false);
  });

  it("masks Discord, Slack, and Telegram targets without exposing secret tokens", () => {
    const discordSecret = "SuperSecretDiscordToken9876543210XYZ";
    const maskedDiscord = maskAlertTarget(
      "discord",
      `https://discord.com/api/webhooks/123456789012345678/${discordSecret}`
    );
    expect(maskedDiscord).not.toContain(discordSecret);
    expect(maskedDiscord).toContain("discord.com/api/webhooks/");
    expect(maskedDiscord).toContain("0XYZ");

    const slackSecret = "VerySecretSlackToken123456789ABCD";
    const maskedSlack = maskAlertTarget(
      "slack",
      ["https://hooks.slack.com", "services", "T01234567", "B01234567", slackSecret].join(
        "/"
      )
    );
    expect(maskedSlack).not.toContain(slackSecret);
    expect(maskedSlack).toContain("hooks.slack.com/services/");
    expect(maskedSlack).toContain("ABCD");

    const tgSecret = "AAHVerySecretBotToken0987654321";
    const maskedTg = maskAlertTarget(
      "telegram",
      `123456789:${tgSecret}:-1009999998888`
    );
    expect(maskedTg).not.toContain(tgSecret);
    expect(maskedTg).toContain("8888");
  });

  it("encodes and decodes trigger flags cleanly", () => {
    const encoded = encodeAlertTriggers({
      onNeedsHuman: true,
      onRunFailure: false,
      onP0Signal: true,
    });
    expect(encoded).toBe("NEEDS_HUMAN,P0_SIGNAL");
    expect(decodeAlertTriggers(encoded)).toEqual({
      onNeedsHuman: true,
      onRunFailure: false,
      onP0Signal: true,
    });
  });

  it("deduplicates identical events within 15 minutes and re-allows after TTL expires", () => {
    const t0 = 1_700_000_000_000;
    const key = "repo_1:NEEDS_HUMAN:issue-42";

    expect(shouldSendDedupedAlert(key, t0)).toBe(true);
    expect(shouldSendDedupedAlert(key, t0 + 5 * 60_000)).toBe(false);
    expect(shouldSendDedupedAlert(key, t0 + 14 * 60_000)).toBe(false);
    // Different event key is unaffected
    expect(shouldSendDedupedAlert("repo_1:NEEDS_HUMAN:issue-43", t0 + 1000)).toBe(
      true
    );
    // After 15 minutes, allowed again
    expect(shouldSendDedupedAlert(key, t0 + 15 * 60_000 + 1)).toBe(true);
  });

  it("delivers Telegram alerts strictly to https://api.telegram.org", async () => {
    let calledUrl = "";
    const fakeFetch: typeof fetch = async (input) => {
      calledUrl = String(input);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const result = await deliverAlertNotification(
      "telegram",
      "123456789:AAHxyzTestBotToken1234567890:-1001234567890",
      "Test alert",
      { fetchImpl: fakeFetch }
    );

    expect(result.ok).toBe(true);
    expect(calledUrl).toBe(
      "https://api.telegram.org/bot123456789:AAHxyzTestBotToken1234567890/sendMessage"
    );
  });
});

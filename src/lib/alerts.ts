export const ALERT_CHANNELS = ["discord", "slack", "telegram"] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

export type AlertTriggerKey = "NEEDS_HUMAN" | "RUN_FAILED" | "P0_SIGNAL";

export interface AlertTriggerFlags {
  onNeedsHuman: boolean;
  onRunFailure: boolean;
  onP0Signal: boolean;
}

export const ALERT_DEDUP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const ALERT_TIMEOUT_MS = 4_000; // 4 seconds

const DISCORD_ALLOWED_HOSTS = new Set(["discord.com", "discordapp.com"]);
const DISCORD_WEBHOOK_PATH = /^\/api\/webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,120}$/;
const SLACK_WEBHOOK_PATH =
  /^\/services\/[A-Za-z0-9]{6,24}\/[A-Za-z0-9]{6,24}\/[A-Za-z0-9]{16,64}$/;
const TELEGRAM_CHAT_ID_REGEX = /^-?\d{5,20}$/;
const TELEGRAM_TOKEN_AND_CHAT_REGEX =
  /^(\d{6,15}:[A-Za-z0-9_-]{20,80}):(-?\d{5,20})$/;

export function isAlertChannel(value: unknown): value is AlertChannel {
  return (
    typeof value === "string" &&
    (ALERT_CHANNELS as readonly string[]).includes(value.trim().toLowerCase())
  );
}

export type ValidateAlertTargetResult =
  | { ok: true; normalizedTarget: string }
  | { ok: false; error: string };

export function parseTelegramTarget(rawTarget: string): {
  botToken: string | null;
  chatId: string;
} | null {
  const trimmed = rawTarget.trim();
  if (TELEGRAM_CHAT_ID_REGEX.test(trimmed)) {
    return { botToken: null, chatId: trimmed };
  }
  const match = trimmed.match(TELEGRAM_TOKEN_AND_CHAT_REGEX);
  if (match) {
    return { botToken: match[1], chatId: match[2] };
  }
  return null;
}

export function validateAlertTarget(
  channel: AlertChannel,
  rawTarget: unknown
): ValidateAlertTargetResult {
  if (typeof rawTarget !== "string" || !rawTarget.trim()) {
    return { ok: false, error: "Alert destination target is required." };
  }
  const trimmed = rawTarget.trim();

  if (channel === "discord") {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        ok: false,
        error:
          "Discord target must be a valid https://discord.com/api/webhooks/... URL.",
      };
    }

    if (
      parsed.protocol !== "https:" ||
      !DISCORD_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase()) ||
      parsed.port !== "" ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.search !== "" ||
      parsed.hash !== "" ||
      !DISCORD_WEBHOOK_PATH.test(parsed.pathname)
    ) {
      return {
        ok: false,
        error:
          "Only official https://discord.com/api/webhooks/{id}/{token} URLs are allowed.",
      };
    }

    return { ok: true, normalizedTarget: parsed.toString() };
  }

  if (channel === "slack") {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        ok: false,
        error:
          "Slack target must be a valid https://hooks.slack.com/services/... URL.",
      };
    }

    if (
      parsed.protocol !== "https:" ||
      parsed.hostname.toLowerCase() !== "hooks.slack.com" ||
      parsed.port !== "" ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.search !== "" ||
      parsed.hash !== "" ||
      !SLACK_WEBHOOK_PATH.test(parsed.pathname)
    ) {
      return {
        ok: false,
        error:
          "Only official https://hooks.slack.com/services/T.../B.../... URLs are allowed.",
      };
    }

    return { ok: true, normalizedTarget: parsed.toString() };
  }

  // Telegram: either numeric chatId (uses server TELEGRAM_BOT_TOKEN) or botToken:chatId
  const parsedTg = parseTelegramTarget(trimmed);
  if (!parsedTg) {
    return {
      ok: false,
      error:
        "Telegram target must be a numeric chatId (e.g. -1001234567890) or botToken:chatId.",
    };
  }
  return { ok: true, normalizedTarget: trimmed };
}

export function maskAlertTarget(channel: string, target: string): string {
  const normalizedChannel = channel.trim().toLowerCase();
  const trimmed = target.trim();

  if (normalizedChannel === "discord") {
    try {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const webhookId = parts[2] ?? "****";
      const token = parts[3] ?? "";
      const idHint =
        webhookId.length > 6 ? `${webhookId.slice(0, 4)}…` : "••••";
      const tokenTail = token.length >= 4 ? token.slice(-4) : "••••";
      return `https://${url.hostname}/api/webhooks/${idHint}/••••${tokenTail}`;
    } catch {
      return "discord:••••••••";
    }
  }

  if (normalizedChannel === "slack") {
    try {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const seg1 = parts[1] ? `${parts[1].slice(0, 3)}•••` : "T•••";
      const seg3 = parts[3] ? `••••${parts[3].slice(-4)}` : "••••";
      return `https://hooks.slack.com/services/${seg1}/B•••/${seg3}`;
    } catch {
      return "slack:••••••••";
    }
  }

  if (normalizedChannel === "telegram") {
    const parsed = parseTelegramTarget(trimmed);
    if (!parsed) return "telegram:••••••••";
    const chatTail =
      parsed.chatId.length > 4
        ? `••••${parsed.chatId.slice(-4)}`
        : parsed.chatId;
    if (parsed.botToken) {
      const botPrefix = parsed.botToken.split(":")[0]?.slice(0, 4) ?? "••";
      return `bot:${botPrefix}…•••• -> chat:${chatTail}`;
    }
    return `chat:${chatTail} (server bot)`;
  }

  return "••••••••";
}

export function encodeAlertTriggers(flags: AlertTriggerFlags): string {
  const list: AlertTriggerKey[] = [];
  if (flags.onNeedsHuman) list.push("NEEDS_HUMAN");
  if (flags.onRunFailure) list.push("RUN_FAILED");
  if (flags.onP0Signal) list.push("P0_SIGNAL");
  return list.join(",");
}

export function decodeAlertTriggers(triggerEvent: string): AlertTriggerFlags {
  const tokens = new Set(
    triggerEvent
      .split(",")
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean)
  );
  return {
    onNeedsHuman: tokens.has("NEEDS_HUMAN"),
    onRunFailure: tokens.has("RUN_FAILED"),
    onP0Signal: tokens.has("P0_SIGNAL"),
  };
}

export function ruleMatchesTrigger(
  triggerEvent: string,
  trigger: AlertTriggerKey
): boolean {
  const flags = decodeAlertTriggers(triggerEvent);
  if (trigger === "NEEDS_HUMAN") return flags.onNeedsHuman;
  if (trigger === "RUN_FAILED") return flags.onRunFailure;
  if (trigger === "P0_SIGNAL") return flags.onP0Signal;
  return false;
}

const globalForAlertDedup = globalThis as unknown as {
  bothqAlertDedup?: Map<string, number>;
};

function getDedupStore(): Map<string, number> {
  if (!globalForAlertDedup.bothqAlertDedup) {
    globalForAlertDedup.bothqAlertDedup = new Map();
  }
  return globalForAlertDedup.bothqAlertDedup;
}

export function clearAlertDedupCache(): void {
  getDedupStore().clear();
}

export function shouldSendDedupedAlert(
  dedupKey: string,
  nowMs: number = Date.now(),
  ttlMs: number = ALERT_DEDUP_WINDOW_MS
): boolean {
  const store = getDedupStore();

  // Opportunistic prune so memory stays tiny
  if (store.size > 500) {
    for (const [k, expiresAt] of store.entries()) {
      if (expiresAt <= nowMs) store.delete(k);
    }
  }

  const existingExpiresAt = store.get(dedupKey);
  if (existingExpiresAt && existingExpiresAt > nowMs) {
    return false;
  }

  store.set(dedupKey, nowMs + ttlMs);
  return true;
}

export interface AlertDeliveryResult {
  ok: boolean;
  error?: string;
}

export async function deliverAlertNotification(
  channel: AlertChannel,
  target: string,
  message: string,
  options: {
    serverTelegramBotToken?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<AlertDeliveryResult> {
  const validated = validateAlertTarget(channel, target);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? ALERT_TIMEOUT_MS;
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    if (channel === "discord") {
      const res = await fetchFn(validated.normalizedTarget, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: message.slice(0, 1900) }),
        signal,
      });
      if (!res.ok) {
        return { ok: false, error: `Discord webhook returned HTTP ${res.status}` };
      }
      return { ok: true };
    }

    if (channel === "slack") {
      const res = await fetchFn(validated.normalizedTarget, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: message.slice(0, 3000) }),
        signal,
      });
      if (!res.ok) {
        return { ok: false, error: `Slack webhook returned HTTP ${res.status}` };
      }
      return { ok: true };
    }

    // Telegram: strictly fixed host https://api.telegram.org
    const parsedTg = parseTelegramTarget(validated.normalizedTarget);
    if (!parsedTg) {
      return { ok: false, error: "Invalid Telegram target format." };
    }
    const token =
      parsedTg.botToken ??
      options.serverTelegramBotToken ??
      process.env.TELEGRAM_BOT_TOKEN?.trim() ??
      "";
    if (!token) {
      return {
        ok: false,
        error:
          "Server TELEGRAM_BOT_TOKEN is not configured. Provide botToken:chatId directly or configure TELEGRAM_BOT_TOKEN.",
      };
    }

    const telegramEndpoint = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetchFn(telegramEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: parsedTg.chatId,
        text: message.slice(0, 3800),
        disable_web_page_preview: true,
      }),
      signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Telegram API returned HTTP ${res.status}`,
      };
    }
    return { ok: true };
  } catch (error) {
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return {
      ok: false,
      error: isTimeout
        ? "Alert delivery timed out (4s limit)."
        : "Alert delivery failed due to network error.",
    };
  }
}

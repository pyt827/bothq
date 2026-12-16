import type { AlertRule } from "@prisma/client";
import { NextResponse } from "next/server";
import {
  decodeAlertTriggers,
  encodeAlertTriggers,
  isAlertChannel,
  maskAlertTarget,
  validateAlertTarget,
} from "@/lib/alerts";
import {
  NO_STORE_HEADERS,
  verifyReadApiAuth,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export function serializeMaskedAlertRule(rule: AlertRule) {
  const triggers = decodeAlertTriggers(rule.triggerEvent);
  return {
    id: rule.id,
    name: rule.name,
    channel: rule.channel,
    maskedTarget: maskAlertTarget(rule.channel, rule.target),
    repoId: rule.repoId,
    onNeedsHuman: triggers.onNeedsHuman,
    onRunFailure: triggers.onRunFailure,
    onP0Signal: triggers.onP0Signal,
    enabled: rule.isEnabled,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString(),
  };
}

export async function GET() {
  const auth = await verifyReadApiAuth();
  if (!auth.ok) return auth.response;

  const db = getDb();
  const rules = await db.alertRule.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(
    {
      ok: true,
      telegramServerBotConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN?.trim()
      ),
      rules: rules.map(serializeMaskedAlertRule),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  let payload: {
    name?: unknown;
    channel?: unknown;
    target?: unknown;
    onNeedsHuman?: unknown;
    onRunFailure?: unknown;
    onP0Signal?: unknown;
    enabled?: unknown;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!isAlertChannel(payload.channel)) {
    return NextResponse.json(
      { ok: false, error: "Channel must be discord, slack, or telegram." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const channel = payload.channel.trim().toLowerCase() as
    | "discord"
    | "slack"
    | "telegram";
  const validatedTarget = validateAlertTarget(channel, payload.target);
  if (!validatedTarget.ok) {
    return NextResponse.json(
      { ok: false, error: validatedTarget.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const onNeedsHuman =
    typeof payload.onNeedsHuman === "boolean" ? payload.onNeedsHuman : true;
  const onRunFailure =
    typeof payload.onRunFailure === "boolean" ? payload.onRunFailure : true;
  const onP0Signal =
    typeof payload.onP0Signal === "boolean" ? payload.onP0Signal : true;
  const enabled = typeof payload.enabled === "boolean" ? payload.enabled : true;

  if (!onNeedsHuman && !onRunFailure && !onP0Signal) {
    return NextResponse.json(
      { ok: false, error: "Enable at least one alert trigger condition." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const defaultName = `${channel.charAt(0).toUpperCase()}${channel.slice(1)} Alert`;
  const name =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim().slice(0, 80)
      : defaultName;

  const db = getDb();
  const created = await db.alertRule.create({
    data: {
      userId: auth.user.id,
      repoId: null,
      name,
      channel,
      target: validatedTarget.normalizedTarget,
      triggerEvent: encodeAlertTriggers({
        onNeedsHuman,
        onRunFailure,
        onP0Signal,
      }),
      isEnabled: enabled,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      rule: serializeMaskedAlertRule(created),
    },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}

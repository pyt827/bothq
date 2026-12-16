import { NextResponse } from "next/server";
import {
  type AlertChannel,
  deliverAlertNotification,
  isAlertChannel,
} from "@/lib/alerts";
import { NO_STORE_HEADERS, verifyWriteApiAuth } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";
import { resolveBaseUrl } from "@/lib/github-config";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const db = getDb();
  const rule = await db.alertRule.findFirst({
    where: { id, userId: auth.user.id },
  });

  if (!rule) {
    return NextResponse.json(
      { ok: false, error: "Alert rule not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  if (!isAlertChannel(rule.channel)) {
    return NextResponse.json(
      { ok: false, error: "Unsupported alert channel" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const baseUrl = resolveBaseUrl(request.headers);
  const testMessage = [
    `[BotHQ Test Alert] ${rule.name}`,
    `User: @${auth.user.login}`,
    `Channel: ${rule.channel}`,
    `Dashboard: ${baseUrl}/dashboard`,
    "Circuit-breaker alert delivery verified.",
  ].join("\n");

  const result = await deliverAlertNotification(
    rule.channel as AlertChannel,
    rule.target,
    testMessage
  );

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        delivered: false,
        error: result.error ?? "Failed to deliver test alert.",
      },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      delivered: true,
      sentAt: new Date().toISOString(),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

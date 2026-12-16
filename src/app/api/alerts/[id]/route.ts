import { NextResponse } from "next/server";
import { serializeMaskedAlertRule } from "@/app/api/alerts/route";
import { decodeAlertTriggers, encodeAlertTriggers } from "@/lib/alerts";
import { NO_STORE_HEADERS, verifyWriteApiAuth } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const db = getDb();
  const existing = await db.alertRule.findFirst({
    where: { id, userId: auth.user.id },
  });

  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "Alert rule not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let payload: {
    name?: unknown;
    enabled?: unknown;
    onNeedsHuman?: unknown;
    onRunFailure?: unknown;
    onP0Signal?: unknown;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const currentFlags = decodeAlertTriggers(existing.triggerEvent);
  const nextFlags = {
    onNeedsHuman:
      typeof payload.onNeedsHuman === "boolean"
        ? payload.onNeedsHuman
        : currentFlags.onNeedsHuman,
    onRunFailure:
      typeof payload.onRunFailure === "boolean"
        ? payload.onRunFailure
        : currentFlags.onRunFailure,
    onP0Signal:
      typeof payload.onP0Signal === "boolean"
        ? payload.onP0Signal
        : currentFlags.onP0Signal,
  };

  const nextEnabled =
    typeof payload.enabled === "boolean" ? payload.enabled : existing.isEnabled;
  const nextName =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim().slice(0, 80)
      : existing.name;

  const updated = await db.alertRule.update({
    where: { id: existing.id },
    data: {
      name: nextName,
      isEnabled: nextEnabled,
      triggerEvent: encodeAlertTriggers(nextFlags),
    },
  });

  return NextResponse.json(
    {
      ok: true,
      rule: serializeMaskedAlertRule(updated),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const db = getDb();
  const existing = await db.alertRule.findFirst({
    where: { id, userId: auth.user.id },
    select: { id: true },
  });

  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "Alert rule not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  await db.alertRule.delete({
    where: { id: existing.id },
  });

  return NextResponse.json(
    { ok: true, deletedId: existing.id },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

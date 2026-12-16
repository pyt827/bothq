import { BoardColumn } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { serializeMaskedAlertRule } from "@/app/api/alerts/route";
import { AlertsConsole } from "@/components/alerts-console";
import { AppNav } from "@/components/app-nav";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Alerts",
  description:
    "Configure zero-cost Discord, Slack, and Telegram circuit-breaker notifications for multi-agent workflows.",
};

export default async function AlertsPage() {
  const user = await requireUser();
  const db = getDb();

  const [rules, totalSignalsCount] = await Promise.all([
    db.alertRule.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    }),
    db.workItem.count({
      where: {
        column: BoardColumn.SIGNAL_INBOX,
        repo: {
          isActive: true,
          installation: { userId: user.id, suspendedAt: null },
        },
      },
    }),
  ]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AppNav
        active="alerts"
        signalsCount={totalSignalsCount}
        user={{
          login: user.login,
          name: user.name,
          avatarUrl: user.avatarUrl,
          planTier: user.planTier,
        }}
      />

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-5 py-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
              CIRCUIT-BREAKER ALERTS
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              Alert Center
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Receive real-time Telegram, Discord, or Slack notifications when
              an agent hits round limits, needs human input, fails a workflow
              run, or detects a P0 signal.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium"
          >
            ← Back to Board
          </Link>
        </header>

        <AlertsConsole
          initialRules={rules.map(serializeMaskedAlertRule)}
          telegramServerBotConfigured={Boolean(
            process.env.TELEGRAM_BOT_TOKEN?.trim()
          )}
        />
      </main>
    </div>
  );
}

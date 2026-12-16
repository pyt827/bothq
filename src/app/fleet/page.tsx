import { BoardColumn } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { FleetConsole } from "@/components/fleet-console";
import { getDb } from "@/lib/db";
import { loadUserFleetRows } from "@/lib/fleet-server";
import { getGithubAppConfig } from "@/lib/github-config";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Fleet",
  description:
    "Inspect and bulk-upgrade non-sensitive GitHub Actions model variables across all connected repositories.",
};

export default async function FleetPage() {
  const user = await requireUser();
  const db = getDb();
  const config = getGithubAppConfig();
  const installUrl = config
    ? `https://github.com/apps/${encodeURIComponent(config.appSlug)}/installations/new`
    : null;

  const [fleetRows, totalSignalsCount] = await Promise.all([
    loadUserFleetRows(user.id),
    db.workItem.count({
      where: {
        column: BoardColumn.SIGNAL_INBOX,
        repo: {
          isActive: true,
          installation: {
            userId: user.id,
            suspendedAt: null,
          },
        },
      },
    }),
  ]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AppNav
        active="fleet"
        signalsCount={totalSignalsCount}
        user={{
          login: user.login,
          name: user.name,
          avatarUrl: user.avatarUrl,
          planTier: user.planTier,
        }}
      />

      <main className="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 py-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
              FLEET MODEL CONTROL
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              Fleet Model Upgrade Console
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Inspect and bulk-upgrade non-sensitive model variables across all
              connected repositories with a single click.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium"
          >
            ← Back to Board
          </Link>
        </header>

        <FleetConsole initialRows={fleetRows} installUrl={installUrl} />
      </main>
    </div>
  );
}

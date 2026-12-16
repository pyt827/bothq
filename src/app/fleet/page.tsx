import { BoardColumn } from "@prisma/client";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { FleetConsole } from "@/components/fleet-console";
import { getDb } from "@/lib/db";
import { loadUserFleetRows } from "@/lib/fleet-server";
import { getGithubAppConfig } from "@/lib/github-config";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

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
    <div className="min-h-screen bg-[#060a12] text-slate-100">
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
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-cyan-400">
              FLEET MODEL CONTROL
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Fleet Model Upgrade Console
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Inspect and bulk-upgrade non-sensitive model variables across all
              connected repositories with a single click.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            ← Back to Board
          </Link>
        </header>

        <FleetConsole initialRows={fleetRows} installUrl={installUrl} />
      </main>
    </div>
  );
}

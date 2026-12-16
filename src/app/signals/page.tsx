import { BoardColumn } from "@prisma/client";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import {
  extractSignalType,
  normalizeLabelNames,
  rankToPriority,
} from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

function extractExcerpt(body: string | null): string {
  if (!body) return "No summary body provided in GitHub issue.";
  const collapsed = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (collapsed.length <= 220) return collapsed;
  return `${collapsed.slice(0, 217)}…`;
}

export default async function SignalsPage() {
  const user = await requireUser();
  const db = getDb();

  const repos = await db.managedRepo.findMany({
    where: {
      isActive: true,
      installation: {
        userId: user.id,
      },
    },
    select: { id: true },
  });

  const repoIds = repos.map((r) => r.id);

  const signals =
    repoIds.length > 0
      ? await db.workItem.findMany({
          where: {
            repoId: { in: repoIds },
            column: BoardColumn.SIGNAL_INBOX,
          },
          include: {
            repo: {
              select: { fullName: true },
            },
          },
          orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
          take: 100,
        })
      : [];

  return (
    <div className="min-h-screen bg-[#060a12] text-slate-100">
      <AppNav
        active="signals"
        signalsCount={signals.length}
        user={{
          login: user.login,
          name: user.name,
          avatarUrl: user.avatarUrl,
          planTier: user.planTier,
        }}
      />

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-5 py-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-cyan-400">
              SIGNAL_INBOX
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Signal Inbox
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Open <code className="text-slate-300">type:intel-report</code> and{" "}
              <code className="text-slate-300">type:traffic-report</code> items
              awaiting promotion into active agent tasks, ordered by priority
              and recency.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            ← Back to Board
          </Link>
        </header>

        {signals.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/60 px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-white">
              Signal Inbox is clear
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-slate-400">
              Open GitHub issues labeled{" "}
              <code className="text-slate-200">type:intel-report</code> or{" "}
              <code className="text-slate-200">type:traffic-report</code>{" "}
              without a workflow status label will appear here automatically via
              sync or webhooks.
            </p>
          </section>
        ) : (
          <section aria-label="Signal cards" className="grid gap-4">
            {signals.map((item) => {
              const rawLabels = Array.isArray(item.labels)
                ? (item.labels as Array<string | { name?: string | null }>)
                : [];
              const normalized = normalizeLabelNames(rawLabels);
              const labelSet = new Set(normalized.map((l) => l.toLowerCase()));
              const signalType = extractSignalType(labelSet);
              const priorityLabel = rankToPriority(item.priority);

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-5 transition hover:border-cyan-500/35"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                          signalType === "traffic-report"
                            ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                            : "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                        }`}
                      >
                        {signalType ?? "signal"}
                      </span>

                      {priorityLabel ? (
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] uppercase ${
                            priorityLabel === "p0"
                              ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                              : priorityLabel === "p1"
                                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                                : "border-sky-500/35 bg-sky-500/10 text-sky-300"
                          }`}
                        >
                          {priorityLabel}
                        </span>
                      ) : null}

                      <span className="font-mono text-xs text-slate-400">
                        {item.repo.fullName} #{item.githubNumber}
                      </span>
                    </div>

                    <time
                      dateTime={item.updatedAt.toISOString()}
                      className="font-mono text-[11px] text-slate-500"
                    >
                      {item.updatedAt.toISOString().replace("T", " ").slice(0, 16)} UTC
                    </time>
                  </div>

                  <h2 className="mt-3 text-base font-semibold text-white">
                    <a
                      href={item.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="transition hover:text-cyan-200"
                    >
                      {item.title}
                    </a>
                  </h2>

                  <p className="mt-2 text-xs leading-6 text-slate-400">
                    {extractExcerpt(item.body)}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {normalized.slice(0, 5).map((label) => (
                        <span
                          key={label}
                          className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400"
                        >
                          {label}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2.5">
                      <a
                        href={item.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
                      >
                        View on GitHub ↗
                      </a>
                      <button
                        type="button"
                        disabled
                        title="Coming in Day 4: promote signal directly to a scoped agent task"
                        className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-1.5 font-mono text-xs text-slate-500"
                      >
                        <span>Promote to Agent Task</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-400">
                          Day 4
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}

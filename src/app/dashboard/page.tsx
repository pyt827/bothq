import { BoardColumn } from "@prisma/client";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { DashboardControls } from "@/components/dashboard-controls";
import { rankToPriority } from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import { getGithubAppConfig } from "@/lib/github-config";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const KANBAN_COLUMNS: ReadonlyArray<{
  key: BoardColumn;
  title: string;
  accentClass: string;
  dotClass: string;
}> = [
  {
    key: BoardColumn.TRIAGE,
    title: "Triage",
    accentClass: "border-slate-800/90",
    dotClass: "bg-sky-400",
  },
  {
    key: BoardColumn.READY,
    title: "Ready",
    accentClass: "border-emerald-500/20",
    dotClass: "bg-emerald-400",
  },
  {
    key: BoardColumn.IN_PROGRESS,
    title: "In Progress",
    accentClass: "border-cyan-500/25",
    dotClass: "bg-cyan-400",
  },
  {
    key: BoardColumn.IN_REVIEW,
    title: "In Review",
    accentClass: "border-violet-500/25",
    dotClass: "bg-violet-400",
  },
  {
    key: BoardColumn.NEEDS_HUMAN,
    title: "Needs Human",
    accentClass: "border-rose-500/30",
    dotClass: "bg-rose-400",
  },
  {
    key: BoardColumn.DONE,
    title: "Done",
    accentClass: "border-slate-800/80",
    dotClass: "bg-slate-500",
  },
];

function getPriorityBadgeStyle(priority: "p0" | "p1" | "p2" | null) {
  if (priority === "p0") {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  if (priority === "p1") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  if (priority === "p2") {
    return "border-sky-500/35 bg-sky-500/10 text-sky-300";
  }
  return "";
}

function getRoundBadgeStyle(round: number, maxRounds: number) {
  if (round >= maxRounds && maxRounds > 0) {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  if (round > 0) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  return "border-slate-700/80 bg-slate-900 text-slate-400";
}

interface DashboardPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const user = await requireUser();
  const params = await searchParams;
  const requestedRepoId =
    typeof params.repo === "string" ? params.repo.trim() : "";

  const config = getGithubAppConfig();
  const installUrl = config
    ? `https://github.com/apps/${encodeURIComponent(config.appSlug)}/installations/new`
    : null;

  const db = getDb();
  const repos = await db.managedRepo.findMany({
    where: {
      isActive: true,
      installation: {
        userId: user.id,
      },
    },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      fullName: true,
    },
  });

  const validSelectedRepoId = repos.some((r) => r.id === requestedRepoId)
    ? requestedRepoId
    : "";

  const repoIds = repos.map((r) => r.id);
  const filteredRepoIds = validSelectedRepoId ? [validSelectedRepoId] : repoIds;

  const allWorkItems =
    filteredRepoIds.length > 0
      ? await db.workItem.findMany({
          where: {
            repoId: { in: filteredRepoIds },
          },
          include: {
            repo: {
              select: { fullName: true },
            },
          },
          orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
          take: 300,
        })
      : [];

  const totalSignalsCount =
    repoIds.length > 0
      ? await db.workItem.count({
          where: {
            repoId: { in: repoIds },
            column: BoardColumn.SIGNAL_INBOX,
          },
        })
      : 0;

  const byColumn = new Map<BoardColumn, typeof allWorkItems>();
  for (const col of KANBAN_COLUMNS) {
    byColumn.set(col.key, []);
  }
  let filteredSignalsCount = 0;
  for (const item of allWorkItems) {
    if (item.column === BoardColumn.SIGNAL_INBOX) {
      filteredSignalsCount += 1;
      continue;
    }
    const bucket = byColumn.get(item.column);
    if (bucket) {
      bucket.push(item);
    }
  }

  const inProgressCount = byColumn.get(BoardColumn.IN_PROGRESS)?.length ?? 0;
  const inReviewCount = byColumn.get(BoardColumn.IN_REVIEW)?.length ?? 0;
  const needsHumanCount = byColumn.get(BoardColumn.NEEDS_HUMAN)?.length ?? 0;

  return (
    <div className="min-h-screen bg-[#060a12] text-slate-100">
      <AppNav
        active="dashboard"
        signalsCount={totalSignalsCount}
        user={{
          login: user.login,
          name: user.name,
          avatarUrl: user.avatarUrl,
          planTier: user.planTier,
        }}
      />

      <main className="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 py-7 sm:px-8">
        {/* Top summary stats */}
        <section
          aria-label="Control plane summary"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Connected Repos
            </span>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {repos.length}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {user.planTier === "FREE"
                ? "Free tier · MVP preview"
                : `${user.planTier} workspace`}
            </p>
          </div>

          <div className="rounded-2xl border border-cyan-500/20 bg-slate-950/75 p-4">
            <span className="font-mono text-[11px] uppercase tracking-wider text-cyan-400">
              In Progress
            </span>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {inProgressCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Active agent work</p>
          </div>

          <div className="rounded-2xl border border-violet-500/20 bg-slate-950/75 p-4">
            <span className="font-mono text-[11px] uppercase tracking-wider text-violet-300">
              In Review
            </span>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {inReviewCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Open PRs &amp; review queue
            </p>
          </div>

          <div className="rounded-2xl border border-rose-500/25 bg-slate-950/75 p-4">
            <span className="font-mono text-[11px] uppercase tracking-wider text-rose-300">
              Needs Human
            </span>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {needsHumanCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Escalated or round-limit
            </p>
          </div>

          <Link
            href="/signals"
            className="group rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4 transition hover:border-cyan-500/40"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400 group-hover:text-cyan-300">
                Signals Inbox
              </span>
              <span className="font-mono text-xs text-slate-500 group-hover:text-cyan-300">
                →
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-white">
              {filteredSignalsCount}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Intel &amp; traffic reports
            </p>
          </Link>
        </section>

        {/* Toolbar */}
        <DashboardControls
          repos={repos}
          selectedRepoId={validSelectedRepoId}
          installUrl={installUrl}
        />

        {/* Empty state or 6-column Kanban */}
        {repos.length === 0 ? (
          <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/60 px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-300">
              GH
            </div>
            <h2 className="mt-4 text-lg font-semibold text-white">
              Connect your first GitHub repository
            </h2>
            <p className="mt-2 max-w-md text-xs leading-6 text-slate-400">
              Install the BotHQ GitHub App on one or more repositories (such as{" "}
              <code className="text-slate-200">botchat</code> or{" "}
              <code className="text-slate-200">bothq</code>) to automatically
              sync Issues, Pull Requests, Workflow Runs, and Signals in real
              time. Zero API keys are ever stored here.
            </p>
            {installUrl ? (
              <a
                href={installUrl}
                className="mt-6 inline-flex items-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-5 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/30"
              >
                + Connect GitHub Repos →
              </a>
            ) : null}
          </section>
        ) : (
          <section
            aria-label="Cross-repository Kanban board"
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-6"
          >
            {KANBAN_COLUMNS.map((col) => {
              const items = byColumn.get(col.key) ?? [];
              return (
                <div
                  key={col.key}
                  className={`flex min-h-[420px] flex-col rounded-2xl border bg-slate-950/60 ${col.accentClass}`}
                >
                  <div className="flex items-center justify-between border-b border-slate-800/80 px-3.5 py-3">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${col.dotClass}`} />
                      <h2 className="text-xs font-semibold tracking-wide text-slate-100">
                        {col.title}
                      </h2>
                    </div>
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                      {items.length}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-2.5 p-2.5">
                    {items.length === 0 ? (
                      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800/70 p-4 text-center font-mono text-[11px] text-slate-600">
                        No items
                      </div>
                    ) : (
                      items.map((item) => {
                        const priorityLabel = rankToPriority(item.priority);
                        return (
                          <article
                            key={item.id}
                            className="group flex flex-col gap-2.5 rounded-xl border border-slate-800/90 bg-slate-900/70 p-3 transition hover:border-cyan-500/40"
                          >
                            <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                              <span className="truncate">
                                {item.repo.fullName}
                              </span>
                              <span className="shrink-0 text-slate-300">
                                #{item.githubNumber}
                              </span>
                            </div>

                            <a
                              href={item.htmlUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="line-clamp-2 text-xs font-medium leading-5 text-slate-100 transition group-hover:text-cyan-200"
                            >
                              {item.title}
                            </a>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="rounded border border-slate-700/80 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                                {item.kind}
                              </span>

                              {item.assigneeAgent ? (
                                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                                  {item.assigneeAgent}
                                </span>
                              ) : null}

                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${getRoundBadgeStyle(
                                  item.currentRound,
                                  item.maxRounds
                                )}`}
                                title="Automated rework rounds"
                              >
                                {item.currentRound}/{item.maxRounds}
                              </span>

                              {priorityLabel ? (
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${getPriorityBadgeStyle(
                                    priorityLabel
                                  )}`}
                                >
                                  {priorityLabel}
                                </span>
                              ) : null}

                              <a
                                href={item.htmlUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-auto font-mono text-[10px] text-slate-500 hover:text-cyan-300"
                                title="Open on GitHub"
                              >
                                ↗
                              </a>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}

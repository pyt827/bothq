import { BoardColumn } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import {
  DashboardBoard,
  type KanbanColumnView,
} from "@/components/dashboard-board";
import { DashboardControls } from "@/components/dashboard-controls";
import type { DrawerWorkItemSummary } from "@/components/work-item-drawer";
import { rankToPriority } from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import { getGithubAppConfig } from "@/lib/github-config";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Real-time cross-repository Kanban board for GitHub Issues, Pull Requests, and coding agents.",
};

const KANBAN_COLUMNS: ReadonlyArray<{
  key: BoardColumn;
  title: string;
  dotColor: string;
}> = [
  {
    key: BoardColumn.TRIAGE,
    title: "Triage",
    dotColor: "var(--neutral-dot)",
  },
  {
    key: BoardColumn.READY,
    title: "Ready",
    dotColor: "var(--success-dot)",
  },
  {
    key: BoardColumn.IN_PROGRESS,
    title: "In Progress",
    dotColor: "var(--info-dot)",
  },
  {
    key: BoardColumn.IN_REVIEW,
    title: "In Review",
    dotColor: "var(--warning-dot)",
  },
  {
    key: BoardColumn.NEEDS_HUMAN,
    title: "Needs Human",
    dotColor: "var(--danger-dot)",
  },
  {
    key: BoardColumn.DONE,
    title: "Done",
    dotColor: "var(--neutral-dot)",
  },
];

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
        suspendedAt: null,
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

  const byColumn = new Map<BoardColumn, DrawerWorkItemSummary[]>();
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
      bucket.push({
        id: item.id,
        kind: item.kind,
        githubNumber: item.githubNumber,
        title: item.title,
        state: item.state,
        column: item.column,
        priority: rankToPriority(item.priority),
        assigneeAgent: item.assigneeAgent,
        htmlUrl: item.htmlUrl,
        currentRound: item.currentRound,
        maxRounds: item.maxRounds,
        repoFullName: item.repo.fullName,
      });
    }
  }

  const inProgressCount = byColumn.get(BoardColumn.IN_PROGRESS)?.length ?? 0;
  const inReviewCount = byColumn.get(BoardColumn.IN_REVIEW)?.length ?? 0;
  const needsHumanCount = byColumn.get(BoardColumn.NEEDS_HUMAN)?.length ?? 0;

  const columnViews: KanbanColumnView[] = KANBAN_COLUMNS.map((col) => ({
    key: col.key,
    title: col.title,
    dotColor: col.dotColor,
    items: byColumn.get(col.key) ?? [],
  }));

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
              Control Plane Board
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Live status across connected repositories. Click any card to open
              the Bot conversation drawer.
            </p>
          </div>
        </div>

        {/* Top 5 KPI Cards */}
        <section
          aria-label="Control plane summary"
          className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="surface-card rounded-xl p-4">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Connected Repos
            </span>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {repos.length}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              {user.planTier === "FREE"
                ? "Free tier · All synced repos"
                : `${user.planTier} workspace`}
            </p>
          </div>

          <div className="surface-card rounded-xl p-4">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              In Progress
            </span>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {inProgressCount}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Active agent execution
            </p>
          </div>

          <div className="surface-card rounded-xl p-4">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              In Review
            </span>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {inReviewCount}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Open PRs &amp; review queue
            </p>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Needs Human
              </span>
              {needsHumanCount > 0 ? (
                <span className="badge-danger rounded-full px-2 py-0.5 text-[10px] font-medium">
                  Attention
                </span>
              ) : null}
            </div>
            <div
              className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums"
              style={{
                color:
                  needsHumanCount > 0
                    ? "var(--danger-fg)"
                    : "var(--text-primary)",
              }}
            >
              {needsHumanCount}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Escalated or round-limit
            </p>
          </div>

          <Link
            href="/signals"
            className="surface-card-interactive group rounded-xl p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)] group-hover:text-[var(--text-primary)]">
                Signals Inbox
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)] transition group-hover:text-[var(--text-primary)]">
                →
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {filteredSignalsCount}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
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

        {/* Empty state or interactive 6-column Kanban */}
        {repos.length === 0 ? (
          <section className="surface-card flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-subtle)] font-mono text-xs font-semibold text-[var(--text-secondary)]">
              GH
            </div>
            <h2 className="mt-4 text-base font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Connect your first GitHub repository
            </h2>
            <p className="mt-2 max-w-md text-xs leading-6 text-[var(--text-secondary)]">
              Install the BotHQ GitHub App on one or more repositories (such as
              your web app or backend repo) to automatically sync Issues, Pull
              Requests, Workflow Runs, and Signals in real time. Zero API keys
              are ever stored here.
            </p>
            {installUrl ? (
              <a
                href={installUrl}
                className="btn-primary mt-6 inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold"
              >
                + Connect GitHub Repos →
              </a>
            ) : null}
          </section>
        ) : (
          <DashboardBoard columns={columnViews} />
        )}
      </main>
    </div>
  );
}

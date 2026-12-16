import { BoardColumn } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { type SignalCardItem, SignalsList } from "@/components/signals-list";
import {
  extractSignalType,
  normalizeLabelNames,
  rankToPriority,
} from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Signals",
  description:
    "Triage incoming intel-report and traffic-report signals and promote them into scoped Agent Tasks.",
};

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
        suspendedAt: null,
      },
    },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true },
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

  const signalCards: SignalCardItem[] = signals.map((item) => {
    const rawLabels = Array.isArray(item.labels)
      ? (item.labels as Array<string | { name?: string | null }>)
      : [];
    const normalized = normalizeLabelNames(rawLabels);
    const labelSet = new Set(normalized.map((l) => l.toLowerCase()));
    return {
      id: item.id,
      repoId: item.repoId,
      repoFullName: item.repo.fullName,
      githubNumber: item.githubNumber,
      title: item.title,
      excerpt: extractExcerpt(item.body),
      htmlUrl: item.htmlUrl,
      updatedAtIso: item.updatedAt.toISOString(),
      signalType: extractSignalType(labelSet),
      priority: rankToPriority(item.priority),
      labels: normalized,
    };
  });

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
              SIGNAL_INBOX
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              Signal Inbox
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Open <code className="font-mono">type:intel-report</code> and{" "}
              <code className="font-mono">type:traffic-report</code> items ready
              for one-click promotion into scoped Agent Tasks.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium"
          >
            ← Back to Board
          </Link>
        </header>

        {signalCards.length === 0 ? (
          <section className="surface-card rounded-2xl px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Signal Inbox is clear
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-[var(--text-secondary)]">
              Open GitHub issues labeled{" "}
              <code className="font-mono">type:intel-report</code> or{" "}
              <code className="font-mono">type:traffic-report</code> without a
              workflow status label will appear here automatically.
            </p>
          </section>
        ) : (
          <SignalsList signals={signalCards} repos={repos} />
        )}
      </main>
    </div>
  );
}

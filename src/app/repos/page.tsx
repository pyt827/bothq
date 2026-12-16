import { BoardColumn } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { findOwnedActiveRepos } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";
import { getGithubAppConfig } from "@/lib/github-config";
import type { RepoHealthReport } from "@/lib/repo-health";
import { runRepoHealthCheck } from "@/lib/repo-health-server";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Repositories",
  description:
    "Inspect 6-point orchestration readiness, sync canonical labels, and manage GitOps rules per repository.",
};

function getStatusPill(status: RepoHealthReport["status"]) {
  if (status === "healthy") {
    return { label: "Healthy", className: "badge-success" };
  }
  if (status === "partial") {
    return { label: "Partial", className: "badge-warning" };
  }
  return { label: "Needs Setup", className: "badge-danger" };
}

export default async function ReposPage() {
  const user = await requireUser();
  const db = getDb();
  const config = getGithubAppConfig();
  const installUrl = config
    ? `https://github.com/apps/${encodeURIComponent(config.appSlug)}/installations/new`
    : null;

  const [repos, totalSignalsCount] = await Promise.all([
    findOwnedActiveRepos(user.id),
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

  const repoEntries = await Promise.all(
    repos.map(async (repo) => {
      try {
        const health = await runRepoHealthCheck(repo);
        return { repo, health, error: null as string | null };
      } catch {
        return {
          repo,
          health: null as RepoHealthReport | null,
          error: "Unable to inspect repository health right now.",
        };
      }
    })
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AppNav
        active="repos"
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
              REPO HEALTH &amp; GITOPS
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              Connected Repositories
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Inspect 6-point orchestration readiness, sync all 16 canonical
              labels, open Bootstrap PRs, and edit rules via GitOps Pull
              Requests.
            </p>
          </div>
          {installUrl ? (
            <a
              href={installUrl}
              className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold"
            >
              + Connect GitHub Repos
            </a>
          ) : null}
        </header>

        {repoEntries.length === 0 ? (
          <section className="surface-card rounded-2xl px-6 py-16 text-center">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              No repositories connected yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-[var(--text-secondary)]">
              Install the BotHQ GitHub App on your repositories to run automated
              health checks and one-click GitOps initialization.
            </p>
            {installUrl ? (
              <a
                href={installUrl}
                className="btn-primary mt-5 inline-flex rounded-lg px-4 py-2 text-xs font-semibold"
              >
                + Connect GitHub Repos →
              </a>
            ) : null}
          </section>
        ) : (
          <section
            aria-label="Repository health list"
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            {repoEntries.map(({ repo, health, error }) => {
              const badge = health ? getStatusPill(health.status) : null;
              return (
                <article
                  key={repo.id}
                  className="surface-card flex flex-col justify-between rounded-2xl p-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate font-mono text-sm font-semibold text-[var(--text-primary)]">
                          {repo.fullName}
                        </h2>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                          {repo.defaultBranch} ·{" "}
                          {repo.isPrivate ? "private" : "public"}
                        </p>
                      </div>
                      {badge && health ? (
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${badge.className}`}
                        >
                          {badge.label} · {health.passedCount}/6
                        </span>
                      ) : (
                        <span className="badge-neutral shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[11px]">
                          Unavailable
                        </span>
                      )}
                    </div>

                    {error ? (
                      <p className="text-xs text-[var(--warning-fg)]">{error}</p>
                    ) : health ? (
                      <>
                        <div className="grid grid-cols-6 gap-1.5">
                          {health.checks.map((check) => (
                            <div
                              key={check.key}
                              title={`${check.title}: ${check.summary}`}
                              className="h-1.5 rounded-full"
                              style={{
                                backgroundColor:
                                  check.status === "pass"
                                    ? "var(--success-dot)"
                                    : check.status === "warn"
                                      ? "var(--warning-dot)"
                                      : "var(--danger-dot)",
                              }}
                            />
                          ))}
                        </div>

                        <dl className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                          <div className="rounded-lg bg-[var(--bg-canvas)] px-2.5 py-2">
                            <dt className="text-[var(--text-muted)]">Labels</dt>
                            <dd className="mt-0.5 font-medium text-[var(--text-primary)] tabular-nums">
                              {health.labels.existingNames.length}/16
                            </dd>
                          </div>
                          <div className="rounded-lg bg-[var(--bg-canvas)] px-2.5 py-2">
                            <dt className="text-[var(--text-muted)]">
                              Dispatch YAML
                            </dt>
                            <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                              {health.hasDispatchWorkflow ? "Present" : "Missing"}
                            </dd>
                          </div>
                          <div className="rounded-lg bg-[var(--bg-canvas)] px-2.5 py-2">
                            <dt className="text-[var(--text-muted)]">
                              Actions PR
                            </dt>
                            <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                              {health.canActionsCreatePr === true
                                ? "Enabled"
                                : health.canActionsCreatePr === false
                                  ? "Disabled"
                                  : "Check Settings"}
                            </dd>
                          </div>
                          <div className="rounded-lg bg-[var(--bg-canvas)] px-2.5 py-2">
                            <dt className="text-[var(--text-muted)]">
                              Model Var
                            </dt>
                            <dd className="mt-0.5 truncate font-medium text-[var(--text-primary)]">
                              {health.codexAstraModelVar ||
                                health.codexModelVar ||
                                "Unset"}
                            </dd>
                          </div>
                        </dl>
                      </>
                    ) : null}
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3.5">
                    <Link
                      href={`/dashboard?repo=${encodeURIComponent(repo.id)}`}
                      className="text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                    >
                      Board →
                    </Link>
                    <Link
                      href={`/repos/${encodeURIComponent(repo.id)}/setup`}
                      className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      Health &amp; GitOps →
                    </Link>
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

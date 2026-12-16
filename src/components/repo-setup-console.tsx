"use client";

import Link from "next/link";
import { useState } from "react";
import type { RepoHealthReport } from "@/lib/repo-health";

export interface GitopsEditableFile {
  path: string;
  slug: string;
  label: string;
  description: string;
  exists: boolean;
  sha: string | null;
  htmlUrl: string | null;
  content: string;
  starterTemplate: string;
}

interface RepoSetupConsoleProps {
  repo: {
    id: string;
    fullName: string;
    defaultBranch: string;
  };
  initialHealth: RepoHealthReport;
  initialConfigFiles: GitopsEditableFile[];
}

function getCheckBadge(status: "pass" | "warn" | "fail") {
  if (status === "pass") return { className: "badge-success", label: "PASS" };
  if (status === "warn") return { className: "badge-warning", label: "WARN" };
  return { className: "badge-danger", label: "ACTION" };
}

export function RepoSetupConsole({
  repo,
  initialHealth,
  initialConfigFiles,
}: RepoSetupConsoleProps) {
  const [health, setHealth] = useState<RepoHealthReport>(initialHealth);
  const [files, setFiles] = useState<GitopsEditableFile[]>(initialConfigFiles);
  const [activePath, setActivePath] = useState<string>(
    initialConfigFiles[0]?.path ?? "AGENTS.md"
  );
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const f of initialConfigFiles) {
      map[f.path] = f.content;
    }
    return map;
  });
  const [commitMessage, setCommitMessage] = useState("");

  const [checkingHealth, setCheckingHealth] = useState(false);
  const [syncingLabels, setSyncingLabels] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [openingConfigPr, setOpeningConfigPr] = useState(false);

  const [notice, setNotice] = useState<{
    text: string;
    prUrl?: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeFile =
    files.find((f) => f.path === activePath) ?? files[0] ?? null;

  async function refreshHealth() {
    setCheckingHealth(true);
    setError(null);
    try {
      const [healthRes, cfgRes] = await Promise.all([
        fetch(`/api/repos/${encodeURIComponent(repo.id)}/health?refresh=1`, {
          cache: "no-store",
        }),
        fetch(`/api/repos/${encodeURIComponent(repo.id)}/config-files`, {
          cache: "no-store",
        }),
      ]);
      const healthData = (await healthRes.json()) as {
        ok?: boolean;
        health?: RepoHealthReport;
        error?: string;
      };
      if (healthRes.ok && healthData.ok && healthData.health) {
        setHealth(healthData.health);
      } else {
        setError(healthData.error ?? "Failed to refresh health report.");
      }

      const cfgData = (await cfgRes.json()) as {
        ok?: boolean;
        files?: GitopsEditableFile[];
      };
      if (cfgRes.ok && cfgData.ok && cfgData.files) {
        setFiles(cfgData.files);
      }
    } catch {
      setError("Network error while refreshing repository health.");
    } finally {
      setCheckingHealth(false);
    }
  }

  async function handleSyncLabels() {
    if (syncingLabels) return;
    setSyncingLabels(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/repos/${encodeURIComponent(repo.id)}/labels/sync`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        createdCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to sync labels.");
      } else {
        setNotice({
          text:
            data.createdCount === 0
              ? "All 16 canonical labels are already present."
              : `Created ${data.createdCount} missing BotHQ label(s) on ${repo.fullName}.`,
        });
        await refreshHealth();
      }
    } catch {
      setError("Network error while syncing labels.");
    } finally {
      setSyncingLabels(false);
    }
  }

  async function handleBootstrapPr() {
    if (bootstrapping) return;
    setBootstrapping(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/repos/${encodeURIComponent(repo.id)}/bootstrap`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        alreadyBootstrapped?: boolean;
        filesCreated?: string[];
        prNumber?: number;
        prUrl?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to create Bootstrap PR.");
      } else if (data.alreadyBootstrapped) {
        setNotice({
          text:
            data.message ??
            "All 3 core orchestration files already exist on default branch.",
        });
      } else {
        setNotice({
          text: `Opened Bootstrap PR #${data.prNumber} adding ${(data.filesCreated ?? []).join(", ")}.`,
          prUrl: data.prUrl ?? null,
        });
      }
    } catch {
      setError("Network error while creating Bootstrap PR.");
    } finally {
      setBootstrapping(false);
    }
  }

  async function handleOpenConfigPr() {
    if (!activeFile || openingConfigPr) return;
    const content = drafts[activeFile.path] ?? "";
    if (!content.trim()) {
      setError("File content cannot be empty.");
      return;
    }

    setOpeningConfigPr(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/repos/${encodeURIComponent(repo.id)}/config-files/pr`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            path: activeFile.path,
            content,
            commitMessage: commitMessage.trim() || undefined,
          }),
        }
      );

      const data = (await res.json()) as {
        ok?: boolean;
        prNumber?: number;
        prUrl?: string;
        branch?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to open GitOps Config PR.");
      } else {
        setCommitMessage("");
        setNotice({
          text: `Opened Config PR #${data.prNumber} on branch ${data.branch} for ${activeFile.path}.`,
          prUrl: data.prUrl ?? null,
        });
      }
    } catch {
      setError("Network error while opening GitOps Config PR.");
    } finally {
      setOpeningConfigPr(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <section className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {health.passedCount} / {health.totalChecks}
            </span>
            <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              checks passed ({health.scorePercent}%)
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Last inspected:{" "}
            <span className="font-mono tabular-nums">
              {health.lastHealthCheckAt.replace("T", " ").slice(0, 19)} UTC
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={checkingHealth}
            onClick={() => void refreshHealth()}
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            {checkingHealth ? "Checking…" : "Re-run Health Check"}
          </button>

          <button
            type="button"
            disabled={syncingLabels || health.labels.isComplete}
            onClick={() => void handleSyncLabels()}
            className="btn-success-soft rounded-lg px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncingLabels
              ? "Syncing Labels…"
              : health.labels.isComplete
                ? "✓ 16 Labels Synced"
                : `Sync Missing Labels (${health.labels.missingLabels.length})`}
          </button>

          <button
            type="button"
            disabled={
              bootstrapping || health.missingBootstrapFiles.length === 0
            }
            onClick={() => void handleBootstrapPr()}
            className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {bootstrapping
              ? "Opening Bootstrap PR…"
              : health.missingBootstrapFiles.length === 0
                ? "✓ Core Files Ready"
                : `Create Bootstrap PR (${health.missingBootstrapFiles.length})`}
          </button>
        </div>
      </section>

      {notice ? (
        <div className="badge-success flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 font-mono text-xs">
          <span>✓ {notice.text}</span>
          {notice.prUrl ? (
            <a
              href={notice.prUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary rounded-lg px-3 py-1 font-sans text-xs font-semibold"
            >
              Open PR on GitHub ↗
            </a>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="badge-danger rounded-xl px-4 py-3 font-mono text-xs">
          {error}
        </div>
      ) : null}

      {/* 6 Health Check Cards */}
      <section
        aria-label="6 repository health checks"
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        {health.checks.map((check) => {
          const badge = getCheckBadge(check.status);
          return (
            <article
              key={check.key}
              className="surface-card flex flex-col justify-between rounded-2xl p-5"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {check.title}
                  </h2>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="text-xs leading-5 text-[var(--text-secondary)]">
                  {check.summary}
                </p>

                {check.key === "labels" &&
                health.labels.missingLabels.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {health.labels.missingLabels.slice(0, 8).map((label) => (
                      <span
                        key={label.name}
                        className="badge-danger rounded px-1.5 py-0.5 font-mono text-[10px]"
                      >
                        {label.name}
                      </span>
                    ))}
                    {health.labels.missingLabels.length > 8 ? (
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        +{health.labels.missingLabels.length - 8} more
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {check.key === "actions_pr_permission" &&
                health.canActionsCreatePr !== true ? (
                  <a
                    href={health.actionsSettingsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 pt-1 font-mono text-xs font-medium text-[var(--accent-fg)] hover:underline"
                  >
                    Open GitHub Actions Settings ↗
                  </a>
                ) : null}

                {check.key === "model_variables" ? (
                  <div className="space-y-2 pt-1">
                    <Link
                      href="/fleet"
                      className="inline-flex font-mono text-xs font-medium text-[var(--accent-fg)] hover:underline"
                    >
                      Configure models on /fleet →
                    </Link>
                    <p className="rounded-lg bg-[var(--bg-canvas)] p-2.5 text-[11px] leading-4 text-[var(--text-secondary)]">
                      <strong className="text-[var(--success-fg)]">
                        BYOK Secrets Reminder:
                      </strong>{" "}
                      {health.secretsReminder}
                    </p>
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>

      {/* GitOps Online Config PR Editor */}
      <section className="surface-card overflow-hidden rounded-2xl">
        <header className="border-b border-[var(--border-subtle)] px-6 py-4">
          <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
            GitOps Online Config Editor (Strict 3-File Allowlist)
          </p>
          <h2 className="mt-0.5 text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Edit Agent Rules &amp; Watchlist via Pull Request
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Every save creates an isolated{" "}
            <code className="font-mono">bothq/config-*</code> branch and opens a
            Pull Request against{" "}
            <code className="font-mono">{repo.defaultBranch}</code> — never
            pushes directly to the default branch.
          </p>
        </header>

        {/* File switcher tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-6 py-3">
          {files.map((file) => {
            const isActive = file.path === activeFile?.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setActivePath(file.path)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-mono text-xs transition ${
                  isActive
                    ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-strong)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{file.label}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-medium uppercase ${
                    file.exists ? "badge-success" : "badge-warning"
                  }`}
                >
                  {file.exists ? "exists" : "new"}
                </span>
              </button>
            );
          })}
        </div>

        {activeFile ? (
          <div className="space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <div>
                <code className="font-mono font-medium text-[var(--text-primary)]">
                  {activeFile.path}
                </code>
                <span className="ml-2 text-[var(--text-muted)]">
                  — {activeFile.description}
                </span>
              </div>
              {activeFile.htmlUrl ? (
                <a
                  href={activeFile.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                >
                  View current on GitHub ↗
                </a>
              ) : null}
            </div>

            <textarea
              rows={16}
              value={drafts[activeFile.path] ?? ""}
              onChange={(e) =>
                setDrafts((prev) => ({
                  ...prev,
                  [activeFile.path]: e.target.value,
                }))
              }
              spellCheck={false}
              className="input-field w-full rounded-xl p-4 font-mono text-xs leading-6"
              style={{ backgroundColor: "var(--bg-canvas)" }}
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                maxLength={120}
                placeholder={`Optional PR title / commit message (default: chore(gitops): update ${activeFile.path})`}
                className="input-field flex-1 rounded-lg px-3.5 py-2 font-mono text-xs"
              />
              <button
                type="button"
                disabled={openingConfigPr}
                onClick={() => void handleOpenConfigPr()}
                className="btn-primary shrink-0 rounded-lg px-5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {openingConfigPr ? "Opening Config PR…" : "Open Config PR →"}
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

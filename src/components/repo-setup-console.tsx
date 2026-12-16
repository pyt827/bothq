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

function getCheckStyle(status: "pass" | "warn" | "fail") {
  if (status === "pass") {
    return {
      border: "border-emerald-500/30",
      badge: "bg-emerald-500/15 text-emerald-300",
      label: "PASS",
    };
  }
  if (status === "warn") {
    return {
      border: "border-amber-500/30",
      badge: "bg-amber-500/15 text-amber-300",
      label: "WARN",
    };
  }
  return {
    border: "border-rose-500/35",
    badge: "bg-rose-500/15 text-rose-300",
    label: "ACTION",
  };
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
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-2xl font-bold text-white">
              {health.passedCount} / {health.totalChecks}
            </span>
            <span className="font-mono text-xs text-slate-400">
              checks passed ({health.scorePercent}%)
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Last inspected:{" "}
            <span className="font-mono text-slate-300">
              {health.lastHealthCheckAt.replace("T", " ").slice(0, 19)} UTC
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={checkingHealth}
            onClick={() => void refreshHealth()}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-50"
          >
            {checkingHealth ? "Checking…" : "Re-run Health Check"}
          </button>

          <button
            type="button"
            disabled={syncingLabels || health.labels.isComplete}
            onClick={() => void handleSyncLabels()}
            className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 font-mono text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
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
            className="rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 font-mono text-xs font-semibold text-cyan-50 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 font-mono text-xs text-emerald-200">
          <span>✓ {notice.text}</span>
          {notice.prUrl ? (
            <a
              href={notice.prUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-emerald-400/40 bg-black/30 px-3 py-1 font-semibold text-emerald-100 hover:border-emerald-300"
            >
              Open PR on GitHub ↗
            </a>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 font-mono text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      {/* 6 Health Check Cards */}
      <section
        aria-label="6 repository health checks"
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        {health.checks.map((check) => {
          const style = getCheckStyle(check.status);
          return (
            <article
              key={check.key}
              className={`flex flex-col justify-between rounded-2xl border bg-slate-950/75 p-5 ${style.border}`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">
                    {check.title}
                  </h2>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${style.badge}`}
                  >
                    {style.label}
                  </span>
                </div>
                <p className="text-xs leading-5 text-slate-400">
                  {check.summary}
                </p>

                {check.key === "labels" &&
                health.labels.missingLabels.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {health.labels.missingLabels.slice(0, 8).map((label) => (
                      <span
                        key={label.name}
                        className="rounded border border-rose-500/25 bg-rose-500/10 px-1.5 py-0.5 font-mono text-[10px] text-rose-200"
                      >
                        {label.name}
                      </span>
                    ))}
                    {health.labels.missingLabels.length > 8 ? (
                      <span className="font-mono text-[10px] text-slate-500">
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
                    className="inline-flex items-center gap-1 pt-1 font-mono text-[11px] text-cyan-300 hover:text-cyan-200"
                  >
                    Open GitHub Actions Settings ↗
                  </a>
                ) : null}

                {check.key === "model_variables" ? (
                  <div className="space-y-1.5 pt-1">
                    <Link
                      href="/fleet"
                      className="inline-flex font-mono text-[11px] text-cyan-300 hover:text-cyan-200"
                    >
                      Configure models on /fleet →
                    </Link>
                    <p className="rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-[11px] leading-4 text-slate-400">
                      <strong className="text-emerald-300">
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

      {/* GitOps Online Config PR Editor (Strict 3-file allowlist) */}
      <section className="overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950/80">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-cyan-400">
              GitOps Online Config Editor (Strict 3-File Allowlist)
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-white">
              Edit Agent Rules &amp; Watchlist via Pull Request
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Every save creates an isolated{" "}
              <code className="text-slate-300">bothq/config-*</code> branch and
              opens a Pull Request against{" "}
              <code className="text-slate-300">{repo.defaultBranch}</code> —
              never pushes directly to the default branch.
            </p>
          </div>
        </header>

        {/* File switcher tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 bg-[#060a12] px-5 py-3">
          {files.map((file) => {
            const isActive = file.path === activeFile?.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setActivePath(file.path)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs transition ${
                  isActive
                    ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-100"
                    : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                <span>{file.label}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] uppercase ${
                    file.exists
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {file.exists ? "exists" : "new"}
                </span>
              </button>
            );
          })}
        </div>

        {activeFile ? (
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div>
                <code className="font-mono text-cyan-300">
                  {activeFile.path}
                </code>
                <span className="ml-2 text-slate-500">
                  — {activeFile.description}
                </span>
              </div>
              {activeFile.htmlUrl ? (
                <a
                  href={activeFile.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[11px] text-slate-400 hover:text-cyan-300"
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
              className="w-full rounded-xl border border-slate-800 bg-[#050810] p-4 font-mono text-xs leading-6 text-slate-100 outline-none focus:border-cyan-500/60"
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                maxLength={120}
                placeholder={`Optional PR title / commit message (default: chore(gitops): update ${activeFile.path})`}
                className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 font-mono text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-cyan-500/60"
              />
              <button
                type="button"
                disabled={openingConfigPr}
                onClick={() => void handleOpenConfigPr()}
                className="shrink-0 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-5 py-2 font-mono text-xs font-semibold text-cyan-50 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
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

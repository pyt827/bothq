"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { TaskComposerModal } from "@/components/task-composer-modal";

export interface RepoOption {
  id: string;
  fullName: string;
}

interface DashboardControlsProps {
  repos: RepoOption[];
  selectedRepoId: string;
  installUrl: string | null;
}

export function DashboardControls({
  repos,
  selectedRepoId,
  installUrl,
}: DashboardControlsProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  function handleRepoChange(nextRepoId: string) {
    if (!nextRepoId) {
      router.push("/dashboard");
    } else {
      router.push(`/dashboard?repo=${encodeURIComponent(nextRepoId)}`);
    }
  }

  async function handleSyncNow() {
    if (syncing || repos.length === 0) return;
    setSyncing(true);
    setSyncMessage(null);
    setSyncError(null);

    const targets = selectedRepoId
      ? repos.filter((r) => r.id === selectedRepoId)
      : repos;

    let totalItems = 0;
    let totalRuns = 0;
    let failedCount = 0;

    for (const repo of targets) {
      try {
        const res = await fetch(
          `/api/repos/${encodeURIComponent(repo.id)}/sync`,
          {
            method: "POST",
            headers: {
              Accept: "application/json",
            },
          }
        );
        if (!res.ok) {
          failedCount += 1;
          continue;
        }
        const data = (await res.json()) as {
          workItemsSynced?: number;
          agentRunsSynced?: number;
        };
        totalItems += data.workItemsSynced ?? 0;
        totalRuns += data.agentRunsSynced ?? 0;
      } catch {
        failedCount += 1;
      }
    }

    setSyncing(false);
    if (failedCount > 0 && failedCount === targets.length) {
      setSyncError("Sync failed. Please verify your GitHub App installation.");
    } else if (failedCount > 0) {
      setSyncMessage(
        `Synced ${totalItems} items (${totalRuns} runs); ${failedCount} repo(s) failed.`
      );
    } else {
      setSyncMessage(
        `Synced ${targets.length} repo(s) · ${totalItems} work items · ${totalRuns} runs`
      );
    }

    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="repo-filter" className="sr-only">
            Filter by repository
          </label>
          <select
            id="repo-filter"
            value={selectedRepoId}
            onChange={(e) => handleRepoChange(e.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2 font-mono text-xs text-slate-200 outline-none transition focus:border-cyan-500/60"
          >
            <option value="">All Repositories ({repos.length})</option>
            {repos.map((repo) => (
              <option key={repo.id} value={repo.id}>
                {repo.fullName}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={syncing || repos.length === 0}
            onClick={handleSyncNow}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2 font-mono text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                syncing ? "animate-pulse bg-cyan-400" : "bg-emerald-400"
              }`}
            />
            {syncing ? "Syncing…" : "Sync Now"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {repos.length > 0 ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
            >
              + New Agent Task
            </button>
          ) : null}

          {installUrl ? (
            <a
              href={installUrl}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25"
            >
              + Connect GitHub Repos
            </a>
          ) : null}
        </div>
      </div>

      {syncMessage ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 font-mono text-xs text-emerald-200">
          ✓ {syncMessage}
        </div>
      ) : null}
      {syncError ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 font-mono text-xs text-rose-200">
          {syncError}
        </div>
      ) : null}

      <TaskComposerModal
        open={composerOpen}
        repos={repos}
        prefill={selectedRepoId ? { repoId: selectedRepoId } : null}
        onClose={() => setComposerOpen(false)}
        onCreated={(created) => {
          setSyncError(null);
          setSyncMessage(
            `Created ${created.repoFullName}#${created.issueNumber} and synced to board.`
          );
        }}
      />
    </div>
  );
}

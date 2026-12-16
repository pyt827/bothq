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
            className="input-field rounded-lg px-3 py-2 font-mono text-xs"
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
            className="btn-secondary inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${syncing ? "animate-pulse" : ""}`}
              style={{
                backgroundColor: syncing
                  ? "var(--info-dot)"
                  : "var(--success-dot)",
              }}
            />
            {syncing ? "Syncing…" : "Sync Now"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {repos.length > 0 ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
            >
              + New Agent Task
            </button>
          ) : null}

          {installUrl ? (
            <a
              href={installUrl}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
            >
              + Connect GitHub Repos
            </a>
          ) : null}
        </div>
      </div>

      {syncMessage ? (
        <div className="badge-success rounded-lg px-3.5 py-2 font-mono text-xs">
          ✓ {syncMessage}
        </div>
      ) : null}
      {syncError ? (
        <div className="badge-danger rounded-lg px-3.5 py-2 font-mono text-xs">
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

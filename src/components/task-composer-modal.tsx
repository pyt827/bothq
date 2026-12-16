"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { TaskAgentChoice, TaskPriority } from "@/lib/task-composer";

export interface ComposerRepoOption {
  id: string;
  fullName: string;
}

export interface TaskComposerPrefill {
  repoId?: string;
  title?: string;
  description?: string;
  targetFiles?: string;
  priority?: TaskPriority;
  agent?: TaskAgentChoice;
  sourceSignalId?: string;
  sourceSignalLabel?: string;
}

interface TaskComposerModalProps {
  open: boolean;
  repos: ComposerRepoOption[];
  prefill?: TaskComposerPrefill | null;
  onClose: () => void;
  onCreated?: (result: {
    issueNumber: number;
    issueUrl: string;
    repoFullName: string;
  }) => void;
}

const AGENT_OPTIONS: ReadonlyArray<{ value: TaskAgentChoice; label: string }> =
  [
    { value: "codex-astra", label: "agent:codex-astra" },
    { value: "codex", label: "agent:codex" },
    { value: "claude", label: "agent:claude" },
    { value: "gemini", label: "agent:gemini" },
    { value: "unassigned", label: "Unassigned" },
  ];

const PRIORITY_OPTIONS: ReadonlyArray<{ value: TaskPriority; label: string }> =
  [
    { value: "p0", label: "P0 · Critical" },
    { value: "p1", label: "P1 · High" },
    { value: "p2", label: "P2 · Normal" },
  ];

interface TaskComposerModalBodyProps {
  repos: ComposerRepoOption[];
  prefill?: TaskComposerPrefill | null;
  onClose: () => void;
  onCreated?: TaskComposerModalProps["onCreated"];
}

function TaskComposerModalBody({
  repos,
  prefill,
  onClose,
  onCreated,
}: TaskComposerModalBodyProps) {
  const router = useRouter();
  const initialRepo =
    (prefill?.repoId && repos.some((r) => r.id === prefill.repoId)
      ? prefill.repoId
      : repos[0]?.id) ?? "";

  const [repoId, setRepoId] = useState(initialRepo);
  const [agent, setAgent] = useState<TaskAgentChoice>(
    prefill?.agent ?? "codex-astra"
  );
  const [priority, setPriority] = useState<TaskPriority>(
    prefill?.priority ?? "p1"
  );
  const [title, setTitle] = useState(prefill?.title ?? "");
  const [description, setDescription] = useState(prefill?.description ?? "");
  const [targetFiles, setTargetFiles] = useState(prefill?.targetFiles ?? "");
  const [dispatchImmediately, setDispatchImmediately] = useState(true);

  const [browserOpen, setBrowserOpen] = useState(false);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [treeRepoId, setTreeRepoId] = useState<string | null>(null);
  const [treeFiles, setTreeFiles] = useState<string[]>([]);
  const [treeQuery, setTreeQuery] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedFileSet = new Set(
    targetFiles
      .split(/\r?\n/)
      .map((line) => line.replace(/^-\s*/, "").replace(/^`|`$/g, "").trim())
      .filter(Boolean)
  );

  async function toggleBrowseRepoFiles() {
    if (browserOpen) {
      setBrowserOpen(false);
      return;
    }
    setBrowserOpen(true);
    if (!repoId || treeRepoId === repoId) return;

    setTreeLoading(true);
    setTreeError(null);
    try {
      const res = await fetch(
        `/api/repos/${encodeURIComponent(repoId)}/tree`,
        {
          cache: "no-store",
          headers: { Accept: "application/json" },
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        files?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.files) {
        setTreeError(data.error ?? "Failed to load repository files.");
      } else {
        setTreeFiles(data.files);
        setTreeRepoId(repoId);
      }
    } catch {
      setTreeError("Network error while loading repository files.");
    } finally {
      setTreeLoading(false);
    }
  }

  function handleRepoSelect(nextRepoId: string) {
    setRepoId(nextRepoId);
    setBrowserOpen(false);
    setTreeRepoId(null);
    setTreeFiles([]);
    setTreeQuery("");
  }

  function togglePickedFile(filePath: string) {
    const currentLines = targetFiles
      .split(/\r?\n/)
      .map((line) => line.replace(/^-\s*/, "").replace(/^`|`$/g, "").trim())
      .filter(Boolean);
    const exists = currentLines.includes(filePath);
    const nextLines = exists
      ? currentLines.filter((line) => line !== filePath)
      : [...currentLines, filePath];
    setTargetFiles(nextLines.join("\n"));
  }

  const filteredTreeFiles = treeQuery.trim()
    ? treeFiles.filter((filePath) =>
        filePath.toLowerCase().includes(treeQuery.trim().toLowerCase())
      )
    : treeFiles;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          repoId,
          agent,
          priority,
          title,
          description,
          targetFiles,
          dispatchImmediately,
          ...(prefill?.sourceSignalId
            ? { sourceSignalId: prefill.sourceSignalId }
            : {}),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        issueNumber?: number;
        issueUrl?: string;
        workItem?: { repoFullName?: string };
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to dispatch agent task.");
        setSubmitting(false);
        return;
      }

      onCreated?.({
        issueNumber: data.issueNumber ?? 0,
        issueUrl: data.issueUrl ?? "",
        repoFullName: data.workItem?.repoFullName ?? "",
      });
      onClose();
      router.refresh();
    } catch {
      setError("Network error while creating task.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
      style={{ backgroundColor: "var(--bg-overlay)" }}
      role="dialog"
      aria-modal="true"
      aria-label="New Agent Task"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        style={{ boxShadow: "var(--shadow-overlay)" }}
      >
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
              {prefill?.sourceSignalId
                ? `Promote Signal · ${prefill.sourceSignalLabel ?? ""}`
                : "Structured Task Dispatch"}
            </p>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              New Agent Task
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="btn-ghost rounded-lg px-2 py-1 font-mono text-xs"
          >
            ✕
          </button>
        </header>

        <form onSubmit={handleSubmit} className="max-h-[82vh] space-y-4 overflow-y-auto p-6">
          {error ? (
            <div className="badge-danger rounded-lg px-3.5 py-2 font-mono text-xs">
              {error}
            </div>
          ) : null}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="task-repo"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Target Repository
              </label>
              <select
                id="task-repo"
                required
                value={repoId}
                onChange={(e) => handleRepoSelect(e.target.value)}
                className="input-field w-full rounded-lg px-3 py-2 font-mono text-xs"
              >
                {repos.map((repo) => (
                  <option key={repo.id} value={repo.id}>
                    {repo.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="task-agent"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Assigned Agent
              </label>
              <select
                id="task-agent"
                value={agent}
                onChange={(e) => setAgent(e.target.value as TaskAgentChoice)}
                className="input-field w-full rounded-lg px-3 py-2 font-mono text-xs"
              >
                {AGENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Priority
            </span>
            <div className="flex flex-wrap gap-2">
              {PRIORITY_OPTIONS.map((opt) => {
                const active = priority === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPriority(opt.value)}
                    className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition ${
                      active
                        ? opt.value === "p0"
                          ? "badge-danger"
                          : opt.value === "p1"
                            ? "badge-warning"
                            : "badge-info"
                        : "btn-secondary"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-title"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Title
            </label>
            <input
              id="task-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Add webhook retry telemetry to /dashboard"
              className="input-field w-full rounded-lg px-3.5 py-2 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-desc"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Objective &amp; Requirements
            </label>
            <textarea
              id="task-desc"
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the goal, constraints, and expected verification criteria…"
              className="input-field w-full rounded-lg px-3.5 py-2 text-xs leading-5"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="task-files"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Allowed / Target Files (optional, one per line)
              </label>
              <button
                type="button"
                disabled={!repoId}
                onClick={() => void toggleBrowseRepoFiles()}
                className="btn-info-soft rounded-lg px-2.5 py-1 text-[11px] font-medium disabled:opacity-50"
              >
                {browserOpen ? "Hide Repo Files" : "Browse Repo Files"}
              </button>
            </div>

            {browserOpen ? (
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                <input
                  type="text"
                  value={treeQuery}
                  onChange={(e) => setTreeQuery(e.target.value)}
                  placeholder="Search files (e.g. src/lib/ or route.ts)…"
                  className="input-field w-full rounded-lg px-3 py-1.5 font-mono text-xs"
                />
                {treeLoading ? (
                  <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                    Loading repository file tree…
                  </p>
                ) : treeError ? (
                  <p className="font-mono text-xs text-[var(--danger-fg)]">
                    {treeError}
                  </p>
                ) : filteredTreeFiles.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                    No matching files found.
                  </p>
                ) : (
                  <div className="max-h-44 space-y-0.5 overflow-y-auto pr-1">
                    {filteredTreeFiles.slice(0, 120).map((filePath) => {
                      const checked = selectedFileSet.has(filePath);
                      return (
                        <label
                          key={filePath}
                          className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-mono text-[11px] transition ${
                            checked
                              ? "bg-[var(--accent-soft)] font-medium text-[var(--accent-fg)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePickedFile(filePath)}
                            className="h-3.5 w-3.5 accent-[var(--accent)]"
                          />
                          <span className="truncate">{filePath}</span>
                        </label>
                      );
                    })}
                    {filteredTreeFiles.length > 120 ? (
                      <p className="px-2 pt-1 font-mono text-[10px] text-[var(--text-muted)]">
                        Showing first 120 of {filteredTreeFiles.length} matches
                        — refine search to narrow down.
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            <textarea
              id="task-files"
              rows={2}
              value={targetFiles}
              onChange={(e) => setTargetFiles(e.target.value)}
              placeholder="src/lib/..."
              className="input-field w-full rounded-lg px-3.5 py-2 font-mono text-xs"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={dispatchImmediately}
              onChange={(e) => setDispatchImmediately(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent)]"
            />
            <span className="text-xs text-[var(--text-primary)]">
              Dispatch immediately (
              <code className="font-mono text-[var(--accent-fg)]">
                status:ready
              </code>
              )
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !repoId}
              className="btn-primary rounded-lg px-5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Creating Issue…" : "Dispatch Task →"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TaskComposerModal({
  open,
  repos,
  prefill,
  onClose,
  onCreated,
}: TaskComposerModalProps) {
  if (!open) return null;

  const modalKey = `${prefill?.sourceSignalId ?? "new"}:${prefill?.repoId ?? ""}:${prefill?.title ?? ""}`;

  return (
    <TaskComposerModalBody
      key={modalKey}
      repos={repos}
      prefill={prefill}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

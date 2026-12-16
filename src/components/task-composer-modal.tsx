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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="New Agent Task"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-800 bg-[#080d17] shadow-2xl shadow-black/70">
        <header className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
              {prefill?.sourceSignalId
                ? `Promote Signal · ${prefill.sourceSignalLabel ?? ""}`
                : "Structured Task Dispatch"}
            </p>
            <h2 className="text-base font-semibold text-white">
              New Agent Task
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-400 hover:border-slate-600 hover:text-white"
          >
            ✕
          </button>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 font-mono text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="task-repo"
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                Target Repository
              </label>
              <select
                id="task-repo"
                required
                value={repoId}
                onChange={(e) => handleRepoSelect(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500/60"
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
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                Assigned Agent
              </label>
              <select
                id="task-agent"
                value={agent}
                onChange={(e) => setAgent(e.target.value as TaskAgentChoice)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500/60"
              >
                {AGENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Priority pills */}
          <div className="space-y-1.5">
            <span className="block font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Priority
            </span>
            <div className="flex flex-wrap gap-2">
              {PRIORITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPriority(opt.value)}
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                    priority === opt.value
                      ? opt.value === "p0"
                        ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                        : opt.value === "p1"
                          ? "border-amber-400/60 bg-amber-500/20 text-amber-100"
                          : "border-sky-400/60 bg-sky-500/20 text-sky-100"
                      : "border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-title"
              className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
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
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500/60"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-desc"
              className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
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
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs leading-5 text-white placeholder-slate-500 outline-none focus:border-cyan-500/60"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="task-files"
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                Allowed / Target Files (optional, one per line)
              </label>
              <button
                type="button"
                disabled={!repoId}
                onClick={() => void toggleBrowseRepoFiles()}
                className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 font-mono text-[10px] font-medium text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
              >
                {browserOpen ? "Hide Repo Files" : "Browse Repo Files"}
              </button>
            </div>

            {browserOpen ? (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#050810] p-3">
                <input
                  type="text"
                  value={treeQuery}
                  onChange={(e) => setTreeQuery(e.target.value)}
                  placeholder="Search files (e.g. src/lib/ or route.ts)…"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-500/50"
                />
                {treeLoading ? (
                  <p className="py-3 text-center font-mono text-[11px] text-slate-400">
                    Loading repository file tree…
                  </p>
                ) : treeError ? (
                  <p className="font-mono text-[11px] text-rose-300">
                    {treeError}
                  </p>
                ) : filteredTreeFiles.length === 0 ? (
                  <p className="py-3 text-center font-mono text-[11px] text-slate-500">
                    No matching files found.
                  </p>
                ) : (
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                    {filteredTreeFiles.slice(0, 120).map((filePath) => {
                      const checked = selectedFileSet.has(filePath);
                      return (
                        <label
                          key={filePath}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 font-mono text-[11px] transition ${
                            checked
                              ? "bg-cyan-500/15 text-cyan-100"
                              : "text-slate-300 hover:bg-slate-900"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePickedFile(filePath)}
                            className="h-3.5 w-3.5 accent-cyan-400"
                          />
                          <span className="truncate">{filePath}</span>
                        </label>
                      );
                    })}
                    {filteredTreeFiles.length > 120 ? (
                      <p className="px-2 pt-1 font-mono text-[10px] text-slate-500">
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
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-cyan-500/60"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={dispatchImmediately}
              onChange={(e) => setDispatchImmediately(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-cyan-400"
            />
            <span className="text-xs text-slate-200">
              Dispatch immediately (<code className="text-cyan-300">status:ready</code>)
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 font-mono text-xs text-slate-300 hover:border-slate-500 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !repoId}
              className="rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-5 py-2 text-xs font-semibold text-cyan-50 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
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

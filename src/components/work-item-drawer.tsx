"use client";
/* eslint-disable @next/next/no-img-element */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ASSIGNABLE_AGENTS,
  type AssignableAgent,
  type WorkItemActionType,
} from "@/lib/work-item-actions";

interface ThreadComment {
  id: number;
  body: string;
  htmlUrl: string;
  createdAt: string;
  updatedAt: string;
  authorLogin: string;
  authorAvatarUrl: string | null;
  isBot: boolean;
}

interface ThreadAgentRun {
  id: string;
  agentProvider: string;
  round: number;
  mode: string;
  status: string;
  githubRunId: string | null;
  githubRunUrl: string | null;
  summary: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

interface ThreadResponse {
  ok: boolean;
  error?: string;
  githubError?: string | null;
  fetchedAt?: string;
  workItem?: {
    id: string;
    kind: "ISSUE" | "PR";
    githubNumber: number;
    title: string;
    body: string | null;
    state: string;
    column: string;
    priority: "p0" | "p1" | "p2" | null;
    authorLogin: string | null;
    assigneeAgent: string | null;
    labels: string[];
    htmlUrl: string;
    headBranch: string | null;
    baseBranch: string | null;
    currentRound: number;
    maxRounds: number;
    needsHumanReason: string | null;
    updatedAt: string;
  };
  repo?: {
    id: string;
    owner: string;
    name: string;
    fullName: string;
  };
  agentRuns?: ThreadAgentRun[];
  comments?: ThreadComment[];
  pullRequest?: {
    merged: boolean;
    draft: boolean;
    mergeable: boolean | null;
    mergeableState: string | null;
    headBranch: string | null;
    baseBranch: string | null;
  } | null;
}

export interface DrawerWorkItemSummary {
  id: string;
  kind: "ISSUE" | "PR";
  githubNumber: number;
  title: string;
  state: string;
  column: string;
  priority: "p0" | "p1" | "p2" | null;
  assigneeAgent: string | null;
  htmlUrl: string;
  currentRound: number;
  maxRounds: number;
  repoFullName: string;
}

interface WorkItemDrawerProps {
  item: DrawerWorkItemSummary | null;
  onClose: () => void;
}

function formatTimestamp(iso: string): string {
  try {
    return iso.replace("T", " ").slice(0, 16) + " UTC";
  } catch {
    return iso;
  }
}

function getMergeBadge(pr: NonNullable<ThreadResponse["pullRequest"]>) {
  if (pr.merged) {
    return {
      label: "Merged",
      className: "border-violet-500/40 bg-violet-500/15 text-violet-200",
    };
  }
  if (pr.draft) {
    return {
      label: "Draft PR",
      className: "border-slate-700 bg-slate-800/80 text-slate-300",
    };
  }
  if (pr.mergeable === true && pr.mergeableState === "clean") {
    return {
      label: "Mergeable",
      className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
    };
  }
  if (pr.mergeable === false || pr.mergeableState === "dirty") {
    return {
      label: "Merge Conflict",
      className: "border-rose-500/40 bg-rose-500/15 text-rose-200",
    };
  }
  return {
    label: pr.mergeableState ? `PR: ${pr.mergeableState}` : "Checking mergeability",
    className: "border-amber-500/35 bg-amber-500/10 text-amber-200",
  };
}

function getRunStatusStyle(status: string): string {
  if (status === "succeeded") {
    return "border-emerald-500/35 bg-emerald-500/10 text-emerald-300";
  }
  if (status === "failed") {
    return "border-rose-500/35 bg-rose-500/10 text-rose-300";
  }
  if (status === "running") {
    return "border-cyan-500/35 bg-cyan-500/10 text-cyan-200";
  }
  return "border-slate-700 bg-slate-900 text-slate-400";
}

function WorkItemDrawerContent({
  item,
  onClose,
}: {
  item: DrawerWorkItemSummary;
  onClose: () => void;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<ThreadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [commentInput, setCommentInput] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmMerge, setConfirmMerge] = useState(false);
  const [switchAgentOpen, setSwitchAgentOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] =
    useState<AssignableAgent>("codex-astra");

  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const workItemId = item.id;

  const loadThreadData = useCallback(
    async (signal?: AbortSignal): Promise<ThreadResponse | null> => {
      try {
        const res = await fetch(
          `/api/work-items/${encodeURIComponent(workItemId)}`,
          {
            method: "GET",
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal,
          }
        );
        return (await res.json()) as ThreadResponse;
      } catch {
        return null;
      }
    },
    [workItemId]
  );

  const handleManualRefresh = useCallback(async () => {
    setRefreshing(true);
    const data = await loadThreadData();
    if (data?.ok) {
      setDetail(data);
      setLoadError(null);
    }
    setRefreshing(false);
  }, [loadThreadData]);

  // Initial fetch + silent 15-second polling while drawer is open
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadInitial() {
      const data = await loadThreadData(controller.signal);
      if (!active) return;
      if (!data) {
        setLoadError("Network error while loading thread.");
      } else if (!data.ok) {
        setLoadError(data.error ?? "Failed to load thread details.");
      } else {
        setDetail(data);
        setLoadError(null);
      }
      setLoading(false);
    }

    void loadInitial();

    const timer = setInterval(() => {
      void loadThreadData().then((data) => {
        if (active && data?.ok) {
          setDetail(data);
        }
      });
    }, 15_000);

    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [loadThreadData]);

  // Close drawer on Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const liveWorkItem = detail?.workItem;
  const kind = liveWorkItem?.kind ?? item.kind;
  const state = liveWorkItem?.state ?? item.state;
  const column = liveWorkItem?.column ?? item.column;
  const assigneeAgent = liveWorkItem?.assigneeAgent ?? item.assigneeAgent;
  const priority = liveWorkItem?.priority ?? item.priority;
  const currentRound = liveWorkItem?.currentRound ?? item.currentRound;
  const maxRounds = liveWorkItem?.maxRounds ?? item.maxRounds;
  const comments = detail?.comments ?? [];
  const agentRuns = detail?.agentRuns ?? [];
  const pullRequest = detail?.pullRequest ?? null;
  const isOpen = state.toLowerCase() === "open" && !pullRequest?.merged;

  async function handleSendComment() {
    const trimmed = commentInput.trim();
    if (!trimmed || sendingComment) return;
    setSendingComment(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await fetch(
        `/api/work-items/${encodeURIComponent(workItemId)}/comment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ body: trimmed }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        comment?: ThreadComment;
      };
      if (!res.ok || !data.ok || !data.comment) {
        setActionError(data.error ?? "Failed to post command comment.");
      } else {
        setCommentInput("");
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                comments: [...(prev.comments ?? []), data.comment!],
              }
            : prev
        );
        setActionNotice("Comment posted to GitHub.");
        setTimeout(() => {
          timelineEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 60);
      }
    } catch {
      setActionError("Network error while sending comment.");
    } finally {
      setSendingComment(false);
    }
  }

  async function handleQuickAction(
    action: WorkItemActionType,
    extra?: { agent?: AssignableAgent; instruction?: string }
  ) {
    if (runningAction) return;
    setRunningAction(action);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await fetch(
        `/api/work-items/${encodeURIComponent(workItemId)}/action`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            action,
            ...(extra?.agent ? { agent: extra.agent } : {}),
            ...(extra?.instruction ? { instruction: extra.instruction } : {}),
          }),
        }
      );

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        comment?: ThreadComment | null;
      };

      if (!res.ok || !data.ok) {
        setActionError(data.error ?? `Action ${action} failed.`);
      } else {
        setConfirmMerge(false);
        setSwitchAgentOpen(false);
        setActionNotice(`Executed "${action.replace(/_/g, " ")}" successfully.`);
        if (data.comment) {
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  comments: [...(prev.comments ?? []), data.comment!],
                }
              : prev
          );
        }
        await handleManualRefresh();
        router.refresh();
      }
    } catch {
      setActionError("Network error while running action.");
    } finally {
      setRunningAction(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Bot conversation for ${item.repoFullName} #${item.githubNumber}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-[#080d17] shadow-2xl shadow-black/70">
        {/* Top Header */}
        <header className="flex items-start justify-between gap-3 border-b border-slate-800/90 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
              <span className="truncate">{item.repoFullName}</span>
              <span className="text-slate-200">#{item.githubNumber}</span>
              <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                {kind}
              </span>
              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] text-cyan-200">
                {column}
              </span>
            </div>
            <h2 className="text-base font-semibold leading-6 text-white">
              {liveWorkItem?.title ?? item.title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing || loading}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200 disabled:opacity-50"
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <a
              href={item.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              Open on GitHub ↗
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-400 transition hover:border-slate-600 hover:text-white"
            >
              ✕
            </button>
          </div>
        </header>

        {/* Metadata strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 bg-slate-950/60 px-5 py-2.5 font-mono text-[11px]">
          {assigneeAgent ? (
            <span className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-cyan-200">
              agent:{assigneeAgent}
            </span>
          ) : (
            <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-500">
              unassigned
            </span>
          )}

          {priority ? (
            <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 uppercase text-amber-200">
              {priority}
            </span>
          ) : null}

          <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-slate-300">
            round {currentRound}/{maxRounds}
          </span>

          {pullRequest ? (
            <span
              className={`rounded-md border px-2 py-0.5 ${getMergeBadge(pullRequest).className}`}
            >
              {getMergeBadge(pullRequest).label}
            </span>
          ) : null}

          {liveWorkItem?.headBranch && liveWorkItem?.baseBranch ? (
            <span className="truncate text-[10px] text-slate-500">
              {liveWorkItem.headBranch} → {liveWorkItem.baseBranch}
            </span>
          ) : null}

          <span className="ml-auto text-[10px] text-slate-500">
            auto-sync 15s
          </span>
        </div>

        {/* Recent workflow runs strip */}
        {agentRuns.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800/80 bg-[#060a12] px-5 py-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Runs:
            </span>
            {agentRuns.slice(0, 4).map((run) =>
              run.githubRunUrl ? (
                <a
                  key={run.id}
                  href={run.githubRunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] transition hover:brightness-125 ${getRunStatusStyle(run.status)}`}
                >
                  {run.agentProvider} · {run.status} ↗
                </a>
              ) : (
                <span
                  key={run.id}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] ${getRunStatusStyle(run.status)}`}
                >
                  {run.agentProvider} · {run.status}
                </span>
              )
            )}
          </div>
        ) : null}

        {/* Scrollable body + conversation timeline */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center font-mono text-xs text-slate-400">
              Loading live GitHub thread…
            </div>
          ) : null}

          {loadError ? (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
              {loadError}
            </div>
          ) : null}

          {detail?.githubError ? (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 font-mono text-xs text-amber-200">
              {detail.githubError}
            </div>
          ) : null}

          {/* Original Issue/PR Body */}
          {!loading ? (
            <article className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800/70 pb-2 font-mono text-[11px] text-slate-400">
                <span>
                  @{liveWorkItem?.authorLogin ?? "author"} · Description
                </span>
                <span>{formatTimestamp(liveWorkItem?.updatedAt ?? "")}</span>
              </div>
              <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-slate-200">
                {liveWorkItem?.body?.trim() || "_No description provided._"}
              </pre>
            </article>
          ) : null}

          {/* Timeline comments */}
          {!loading ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                <span>CONVERSATION TIMELINE ({comments.length})</span>
              </div>

              {comments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 p-5 text-center font-mono text-xs text-slate-500">
                  No comments yet. Send a command below to wake your Bot.
                </div>
              ) : (
                comments.map((comment) => (
                  <article
                    key={comment.id}
                    className={`rounded-2xl border p-4 ${
                      comment.isBot
                        ? "border-cyan-500/30 bg-cyan-950/20"
                        : "border-slate-800/90 bg-slate-900/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {comment.authorAvatarUrl ? (
                          <img
                            src={comment.authorAvatarUrl}
                            alt={comment.authorLogin}
                            className="h-5 w-5 rounded-full border border-slate-700 object-cover"
                          />
                        ) : (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 font-mono text-[9px] text-slate-300">
                            {comment.authorLogin.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span className="font-mono text-xs font-medium text-slate-100">
                          @{comment.authorLogin}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            comment.isBot
                              ? "border border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
                              : "border border-slate-700 bg-slate-800 text-slate-300"
                          }`}
                        >
                          {comment.isBot ? "BOT" : "HUMAN"}
                        </span>
                      </div>
                      <a
                        href={comment.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[10px] text-slate-500 hover:text-cyan-300"
                      >
                        {formatTimestamp(comment.createdAt)} ↗
                      </a>
                    </div>
                    <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-slate-200">
                      {comment.body}
                    </pre>
                  </article>
                ))
              )}
              <div ref={timelineEndRef} />
            </div>
          ) : null}
        </div>

        {/* Bottom Commander Action Bar + Direct Chat Input */}
        <footer className="space-y-3 border-t border-slate-800/90 bg-[#060a12] px-5 py-4">
          {actionNotice ? (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-200">
              ✓ {actionNotice}
            </div>
          ) : null}
          {actionError ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-mono text-[11px] text-rose-200">
              {actionError}
            </div>
          ) : null}

          {/* Quick command buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {kind === "PR" ? (
              <>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("codex_fix")}
                  className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
                >
                  {runningAction === "codex_fix" ? "Sending…" : "/codex-fix"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("codex_review")}
                  className="rounded-lg border border-violet-500/35 bg-violet-500/10 px-2.5 py-1.5 font-mono text-[11px] font-medium text-violet-200 transition hover:bg-violet-500/20 disabled:opacity-50"
                >
                  {runningAction === "codex_review"
                    ? "Requesting…"
                    : "@codex review"}
                </button>
                {isOpen ? (
                  confirmMerge ? (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2 py-1">
                      <span className="font-mono text-[11px] text-emerald-200">
                        Confirm squash merge?
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(runningAction)}
                        onClick={() => void handleQuickAction("squash_merge")}
                        className="rounded bg-emerald-500 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {runningAction === "squash_merge"
                          ? "Merging…"
                          : "Confirm"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmMerge(false)}
                        className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(runningAction)}
                      onClick={() => setConfirmMerge(true)}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      Squash Merge
                    </button>
                  )
                ) : null}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("dispatch_ready")}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  {runningAction === "dispatch_ready"
                    ? "Dispatching…"
                    : "Dispatch Ready"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => setSwitchAgentOpen((open) => !open)}
                  className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
                >
                  Switch Agent
                </button>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("codex_fix")}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 transition hover:border-cyan-500/40 disabled:opacity-50"
                >
                  /codex-fix
                </button>
              </>
            )}

            <button
              type="button"
              disabled={Boolean(runningAction)}
              onClick={() => void handleQuickAction("escalate_human")}
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[11px] text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              Needs Human
            </button>

            {isOpen ? (
              <button
                type="button"
                disabled={Boolean(runningAction)}
                onClick={() => void handleQuickAction("close_item")}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
              >
                Close
              </button>
            ) : !pullRequest?.merged ? (
              <button
                type="button"
                disabled={Boolean(runningAction)}
                onClick={() => void handleQuickAction("reopen_item")}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-200 disabled:opacity-50"
              >
                Reopen
              </button>
            ) : null}
          </div>

          {/* Inline Switch Agent selector */}
          {switchAgentOpen ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-500/30 bg-slate-950/90 p-2.5">
              <span className="font-mono text-[11px] text-slate-400">
                Target agent:
              </span>
              <select
                value={selectedAgent}
                onChange={(e) =>
                  setSelectedAgent(e.target.value as AssignableAgent)
                }
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-100 outline-none"
              >
                {ASSIGNABLE_AGENTS.map((agent) => (
                  <option key={agent} value={agent}>
                    agent:{agent}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={Boolean(runningAction)}
                onClick={() =>
                  void handleQuickAction("switch_agent", {
                    agent: selectedAgent,
                  })
                }
                className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-3 py-1 font-mono text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
              >
                {runningAction === "switch_agent" ? "Switching…" : "Apply"}
              </button>
            </div>
          ) : null}

          {/* Direct chat box */}
          <div className="space-y-2">
            <textarea
              rows={3}
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleSendComment();
                }
              }}
              placeholder="Write a direct instruction or comment to wake the Bot (Cmd/Ctrl + Enter to send)…"
              className="w-full resize-none rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs leading-5 text-slate-100 placeholder-slate-500 outline-none transition focus:border-cyan-500/60"
            />
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] text-slate-500">
                Cmd/Ctrl + Enter · Posts directly to GitHub thread
              </span>
              <button
                type="button"
                disabled={sendingComment || !commentInput.trim()}
                onClick={() => void handleSendComment()}
                className="rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-1.5 font-mono text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sendingComment ? "Sending…" : "Send Command →"}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

export function WorkItemDrawer({ item, onClose }: WorkItemDrawerProps) {
  if (!item) return null;
  return <WorkItemDrawerContent key={item.id} item={item} onClose={onClose} />;
}

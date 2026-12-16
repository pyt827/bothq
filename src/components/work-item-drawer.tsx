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
  if (!iso) return "";
  try {
    return iso.replace("T", " ").slice(0, 16) + " UTC";
  } catch {
    return iso;
  }
}

function getMergeBadge(pr: NonNullable<ThreadResponse["pullRequest"]>) {
  if (pr.merged) {
    return { label: "Merged", className: "badge-success" };
  }
  if (pr.draft) {
    return { label: "Draft PR", className: "badge-neutral" };
  }
  if (pr.mergeable === true && pr.mergeableState === "clean") {
    return { label: "Mergeable", className: "badge-success" };
  }
  if (pr.mergeable === false || pr.mergeableState === "dirty") {
    return { label: "Merge Conflict", className: "badge-danger" };
  }
  return {
    label: pr.mergeableState
      ? `PR: ${pr.mergeableState}`
      : "Checking mergeability",
    className: "badge-warning",
  };
}

function getRunStatusClass(status: string): string {
  if (status === "succeeded") return "badge-success";
  if (status === "failed") return "badge-danger";
  if (status === "running") return "badge-info";
  return "badge-neutral";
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
      className="fixed inset-0 z-40 flex justify-end backdrop-blur-xs"
      style={{ backgroundColor: "var(--bg-overlay)" }}
      role="dialog"
      aria-modal="true"
      aria-label={`Bot conversation for ${item.repoFullName} #${item.githubNumber}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        style={{ boxShadow: "var(--shadow-overlay)" }}
      >
        {/* Top Header */}
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
              <span className="truncate">{item.repoFullName}</span>
              <span className="font-medium text-[var(--text-primary)] tabular-nums">
                #{item.githubNumber}
              </span>
              <span className="badge-neutral rounded px-1.5 py-0.5 text-[10px]">
                {kind}
              </span>
              <span className="badge-info rounded px-1.5 py-0.5 text-[10px]">
                {column}
              </span>
            </div>
            <h2 className="text-base font-semibold leading-6 tracking-[-0.015em] text-[var(--text-primary)]">
              {liveWorkItem?.title ?? item.title}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing || loading}
              className="btn-secondary rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <a
              href={item.htmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary rounded-lg px-2.5 py-1.5 text-xs font-medium"
            >
              GitHub ↗
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="btn-ghost rounded-lg px-2 py-1.5 font-mono text-xs"
            >
              ✕
            </button>
          </div>
        </header>

        {/* Metadata strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-6 py-2.5 font-mono text-[11px]">
          {assigneeAgent ? (
            <span className="badge-info rounded-md px-2 py-0.5">
              agent:{assigneeAgent}
            </span>
          ) : (
            <span className="badge-neutral rounded-md px-2 py-0.5">
              unassigned
            </span>
          )}

          {priority ? (
            <span
              className={`rounded-md px-2 py-0.5 uppercase ${
                priority === "p0"
                  ? "badge-danger"
                  : priority === "p1"
                    ? "badge-warning"
                    : "badge-info"
              }`}
            >
              {priority}
            </span>
          ) : null}

          <span className="badge-neutral rounded-md px-2 py-0.5 tabular-nums">
            round {currentRound}/{maxRounds}
          </span>

          {pullRequest ? (
            <span
              className={`rounded-md px-2 py-0.5 ${getMergeBadge(pullRequest).className}`}
            >
              {getMergeBadge(pullRequest).label}
            </span>
          ) : null}

          {liveWorkItem?.headBranch && liveWorkItem?.baseBranch ? (
            <span className="truncate text-[10px] text-[var(--text-muted)]">
              {liveWorkItem.headBranch} → {liveWorkItem.baseBranch}
            </span>
          ) : null}

          <span className="ml-auto text-[10px] text-[var(--text-muted)]">
            auto-sync 15s
          </span>
        </div>

        {/* Recent workflow runs strip */}
        {agentRuns.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Runs
            </span>
            {agentRuns.slice(0, 4).map((run) =>
              run.githubRunUrl ? (
                <a
                  key={run.id}
                  href={run.githubRunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`rounded px-2 py-0.5 font-mono text-[10px] transition hover:opacity-80 ${getRunStatusClass(run.status)}`}
                >
                  {run.agentProvider} · {run.status} ↗
                </a>
              ) : (
                <span
                  key={run.id}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] ${getRunStatusClass(run.status)}`}
                >
                  {run.agentProvider} · {run.status}
                </span>
              )
            )}
          </div>
        ) : null}

        {/* Scrollable body + conversation timeline */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--bg-canvas)] px-6 py-5">
          {loading ? (
            <div className="surface-card rounded-xl p-6 text-center text-xs text-[var(--text-muted)]">
              Loading live GitHub thread…
            </div>
          ) : null}

          {loadError ? (
            <div className="badge-danger rounded-xl p-4 text-xs">
              {loadError}
            </div>
          ) : null}

          {detail?.githubError ? (
            <div className="badge-warning rounded-xl p-3 font-mono text-xs">
              {detail.githubError}
            </div>
          ) : null}

          {/* Original Issue/PR Body */}
          {!loading ? (
            <article className="surface-card rounded-xl p-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-secondary)]">
                  @{liveWorkItem?.authorLogin ?? "author"} · Description
                </span>
                <span>{formatTimestamp(liveWorkItem?.updatedAt ?? "")}</span>
              </div>
              <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-[13px] leading-6 text-[var(--text-primary)]">
                {liveWorkItem?.body?.trim() || "No description provided."}
              </pre>
            </article>
          ) : null}

          {/* Timeline comments */}
          {!loading ? (
            <div className="space-y-3">
              <div className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Timeline ({comments.length})
              </div>

              {comments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
                  No comments yet. Send a command below to wake your Bot.
                </div>
              ) : (
                comments.map((comment) => (
                  <article
                    key={comment.id}
                    className="rounded-xl border p-4"
                    style={
                      comment.isBot
                        ? {
                            backgroundColor: "var(--info-bg)",
                            borderColor: "var(--info-border)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-subtle)",
                          }
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {comment.authorAvatarUrl ? (
                          <img
                            src={comment.authorAvatarUrl}
                            alt={comment.authorLogin}
                            className="h-5 w-5 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-subtle)] font-mono text-[9px] font-medium text-[var(--text-secondary)]">
                            {comment.authorLogin.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          @{comment.authorLogin}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                            comment.isBot ? "badge-info" : "badge-neutral"
                          }`}
                        >
                          {comment.isBot ? "BOT" : "HUMAN"}
                        </span>
                      </div>
                      <a
                        href={comment.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[10px] text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                      >
                        {formatTimestamp(comment.createdAt)} ↗
                      </a>
                    </div>
                    <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-[13px] leading-6 text-[var(--text-primary)]">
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
        <footer className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-4">
          {actionNotice ? (
            <div className="badge-success rounded-lg px-3 py-1.5 font-mono text-xs">
              ✓ {actionNotice}
            </div>
          ) : null}
          {actionError ? (
            <div className="badge-danger rounded-lg px-3 py-1.5 font-mono text-xs">
              {actionError}
            </div>
          ) : null}

          {/* Quick command bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {kind === "PR" ? (
              <>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("codex_fix")}
                  className="btn-info-soft rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-medium disabled:opacity-50"
                >
                  {runningAction === "codex_fix" ? "Sending…" : "/codex-fix"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("codex_review")}
                  className="btn-secondary rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-medium disabled:opacity-50"
                >
                  {runningAction === "codex_review"
                    ? "Requesting…"
                    : "@codex review"}
                </button>
                {isOpen ? (
                  confirmMerge ? (
                    <div className="badge-success inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1">
                      <span className="text-[11px] font-medium">
                        Confirm squash merge?
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(runningAction)}
                        onClick={() => void handleQuickAction("squash_merge")}
                        className="btn-primary rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-50"
                      >
                        {runningAction === "squash_merge"
                          ? "Merging…"
                          : "Confirm"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmMerge(false)}
                        className="btn-ghost rounded px-1.5 py-0.5 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(runningAction)}
                      onClick={() => setConfirmMerge(true)}
                      className="btn-success-soft rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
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
                  className="btn-success-soft rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                >
                  {runningAction === "dispatch_ready"
                    ? "Dispatching…"
                    : "Dispatch Ready"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => setSwitchAgentOpen((open) => !open)}
                  className="btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                >
                  Switch Agent
                </button>
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => void handleQuickAction("codex_fix")}
                  className="btn-info-soft rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-medium disabled:opacity-50"
                >
                  /codex-fix
                </button>
              </>
            )}

            <button
              type="button"
              disabled={Boolean(runningAction)}
              onClick={() => void handleQuickAction("escalate_human")}
              className="btn-danger-soft rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
            >
              Needs Human
            </button>

            {isOpen ? (
              <button
                type="button"
                disabled={Boolean(runningAction)}
                onClick={() => void handleQuickAction("close_item")}
                className="btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
              >
                Close
              </button>
            ) : !pullRequest?.merged ? (
              <button
                type="button"
                disabled={Boolean(runningAction)}
                onClick={() => void handleQuickAction("reopen_item")}
                className="btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
              >
                Reopen
              </button>
            ) : null}
          </div>

          {/* Inline Switch Agent selector */}
          {switchAgentOpen ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
              <span className="text-xs text-[var(--text-secondary)]">
                Target agent:
              </span>
              <select
                value={selectedAgent}
                onChange={(e) =>
                  setSelectedAgent(e.target.value as AssignableAgent)
                }
                className="input-field rounded-lg px-2.5 py-1 font-mono text-xs"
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
                className="btn-primary rounded-lg px-3 py-1 text-xs font-semibold disabled:opacity-50"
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
              className="input-field w-full resize-none rounded-xl px-3.5 py-2.5 text-xs leading-5"
            />
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                Cmd/Ctrl + Enter · Posts directly to GitHub thread
              </span>
              <button
                type="button"
                disabled={sendingComment || !commentInput.trim()}
                onClick={() => void handleSendComment()}
                className="btn-primary rounded-lg px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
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

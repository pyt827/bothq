"use client";

import { useState } from "react";
import {
  type ComposerRepoOption,
  TaskComposerModal,
  type TaskComposerPrefill,
} from "@/components/task-composer-modal";

export interface SignalCardItem {
  id: string;
  repoId: string;
  repoFullName: string;
  githubNumber: number;
  title: string;
  excerpt: string;
  htmlUrl: string;
  updatedAtIso: string;
  signalType: "intel-report" | "traffic-report" | null;
  priority: "p0" | "p1" | "p2" | null;
  labels: string[];
}

interface SignalsListProps {
  signals: SignalCardItem[];
  repos: ComposerRepoOption[];
}

export function SignalsList({ signals, repos }: SignalsListProps) {
  const [prefill, setPrefill] = useState<TaskComposerPrefill | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [promotedNotice, setPromotedNotice] = useState<string | null>(null);

  function openPromoteModal(item: SignalCardItem) {
    setPrefill({
      repoId: item.repoId,
      title: `[Signal #${item.githubNumber}] ${item.title}`.slice(0, 200),
      description: `Follow up on ${item.signalType ?? "signal"} report #${item.githubNumber} (${item.htmlUrl}):\n\n${item.excerpt}`,
      priority: item.priority ?? "p1",
      agent: "codex-astra",
      sourceSignalId: item.id,
      sourceSignalLabel: `${item.repoFullName}#${item.githubNumber}`,
    });
    setModalOpen(true);
  }

  return (
    <div className="space-y-4">
      {promotedNotice ? (
        <div className="badge-success rounded-xl px-4 py-2.5 font-mono text-xs">
          ✓ {promotedNotice}
        </div>
      ) : null}

      <section aria-label="Signal cards" className="grid gap-4">
        {signals.map((item) => (
          <article
            key={item.id}
            className="surface-card rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                    item.signalType === "traffic-report"
                      ? "badge-warning"
                      : "badge-info"
                  }`}
                >
                  {item.signalType ?? "signal"}
                </span>

                {item.priority ? (
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium uppercase ${
                      item.priority === "p0"
                        ? "badge-danger"
                        : item.priority === "p1"
                          ? "badge-warning"
                          : "badge-info"
                    }`}
                  >
                    {item.priority}
                  </span>
                ) : null}

                <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                  {item.repoFullName} #{item.githubNumber}
                </span>
              </div>

              <time
                dateTime={item.updatedAtIso}
                className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums"
              >
                {item.updatedAtIso.replace("T", " ").slice(0, 16)} UTC
              </time>
            </div>

            <h2 className="mt-3 text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              <a
                href={item.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-[var(--accent-fg)]"
              >
                {item.title}
              </a>
            </h2>

            <p className="mt-2 text-xs leading-6 text-[var(--text-secondary)]">
              {item.excerpt}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.labels.slice(0, 5).map((label) => (
                  <span
                    key={label}
                    className="badge-neutral rounded px-2 py-0.5 font-mono text-[10px]"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={item.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  View on GitHub ↗
                </a>
                <button
                  type="button"
                  onClick={() => openPromoteModal(item)}
                  className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  Promote to Agent Task →
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <TaskComposerModal
        open={modalOpen}
        repos={repos}
        prefill={prefill}
        onClose={() => setModalOpen(false)}
        onCreated={(created) => {
          setPromotedNotice(
            `Promoted to ${created.repoFullName}#${created.issueNumber} and linked back to the source signal.`
          );
        }}
      />
    </div>
  );
}

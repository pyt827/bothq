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
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 font-mono text-xs text-emerald-200">
          ✓ {promotedNotice}
        </div>
      ) : null}

      <section aria-label="Signal cards" className="grid gap-4">
        {signals.map((item) => (
          <article
            key={item.id}
            className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-5 transition hover:border-cyan-500/35"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                    item.signalType === "traffic-report"
                      ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                      : "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                  }`}
                >
                  {item.signalType ?? "signal"}
                </span>

                {item.priority ? (
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] uppercase ${
                      item.priority === "p0"
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        : item.priority === "p1"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                          : "border-sky-500/35 bg-sky-500/10 text-sky-300"
                    }`}
                  >
                    {item.priority}
                  </span>
                ) : null}

                <span className="font-mono text-xs text-slate-400">
                  {item.repoFullName} #{item.githubNumber}
                </span>
              </div>

              <time
                dateTime={item.updatedAtIso}
                className="font-mono text-[11px] text-slate-500"
              >
                {item.updatedAtIso.replace("T", " ").slice(0, 16)} UTC
              </time>
            </div>

            <h2 className="mt-3 text-base font-semibold text-white">
              <a
                href={item.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="transition hover:text-cyan-200"
              >
                {item.title}
              </a>
            </h2>

            <p className="mt-2 text-xs leading-6 text-slate-400">
              {item.excerpt}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.labels.slice(0, 5).map((label) => (
                  <span
                    key={label}
                    className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2.5">
                <a
                  href={item.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-200"
                >
                  View on GitHub ↗
                </a>
                <button
                  type="button"
                  onClick={() => openPromoteModal(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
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

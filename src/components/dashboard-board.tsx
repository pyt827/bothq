"use client";

import { useState } from "react";
import {
  type DrawerWorkItemSummary,
  WorkItemDrawer,
} from "@/components/work-item-drawer";

export interface KanbanColumnView {
  key: string;
  title: string;
  accentClass: string;
  dotClass: string;
  items: DrawerWorkItemSummary[];
}

interface DashboardBoardProps {
  columns: KanbanColumnView[];
}

function getPriorityBadgeStyle(priority: "p0" | "p1" | "p2" | null) {
  if (priority === "p0") {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  if (priority === "p1") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  if (priority === "p2") {
    return "border-sky-500/35 bg-sky-500/10 text-sky-300";
  }
  return "";
}

function getRoundBadgeStyle(round: number, maxRounds: number) {
  if (round >= maxRounds && maxRounds > 0) {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  if (round > 0) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  return "border-slate-700/80 bg-slate-900 text-slate-400";
}

export function DashboardBoard({ columns }: DashboardBoardProps) {
  const [selectedItem, setSelectedItem] =
    useState<DrawerWorkItemSummary | null>(null);

  return (
    <>
      <section
        aria-label="Cross-repository Kanban board"
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-6"
      >
        {columns.map((col) => (
          <div
            key={col.key}
            className={`flex min-h-[420px] flex-col rounded-2xl border bg-slate-950/60 ${col.accentClass}`}
          >
            <div className="flex items-center justify-between border-b border-slate-800/80 px-3.5 py-3">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${col.dotClass}`} />
                <h2 className="text-xs font-semibold tracking-wide text-slate-100">
                  {col.title}
                </h2>
              </div>
              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                {col.items.length}
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-2.5 p-2.5">
              {col.items.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800/70 p-4 text-center font-mono text-[11px] text-slate-600">
                  No items
                </div>
              ) : (
                col.items.map((item) => (
                  <article
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedItem(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedItem(item);
                      }
                    }}
                    className="group flex cursor-pointer flex-col gap-2.5 rounded-xl border border-slate-800/90 bg-slate-900/70 p-3 text-left transition hover:border-cyan-500/45 hover:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                      <span className="truncate">{item.repoFullName}</span>
                      <span className="shrink-0 text-slate-300">
                        #{item.githubNumber}
                      </span>
                    </div>

                    <div className="line-clamp-2 text-xs font-medium leading-5 text-slate-100 transition group-hover:text-cyan-200">
                      {item.title}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="rounded border border-slate-700/80 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {item.kind}
                      </span>

                      {item.assigneeAgent ? (
                        <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                          {item.assigneeAgent}
                        </span>
                      ) : null}

                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${getRoundBadgeStyle(
                          item.currentRound,
                          item.maxRounds
                        )}`}
                        title="Automated rework rounds"
                      >
                        {item.currentRound}/{item.maxRounds}
                      </span>

                      {item.priority ? (
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${getPriorityBadgeStyle(
                            item.priority
                          )}`}
                        >
                          {item.priority}
                        </span>
                      ) : null}

                      <a
                        href={item.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="ml-auto font-mono text-[10px] text-slate-500 hover:text-cyan-300"
                        title="Open on GitHub"
                      >
                        ↗
                      </a>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        ))}
      </section>

      <WorkItemDrawer
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
      />
    </>
  );
}

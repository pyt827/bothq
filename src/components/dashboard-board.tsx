"use client";

import { useState } from "react";
import {
  type DrawerWorkItemSummary,
  WorkItemDrawer,
} from "@/components/work-item-drawer";

export interface KanbanColumnView {
  key: string;
  title: string;
  dotColor: string;
  items: DrawerWorkItemSummary[];
}

interface DashboardBoardProps {
  columns: KanbanColumnView[];
}

function getPriorityBadgeClass(priority: "p0" | "p1" | "p2" | null) {
  if (priority === "p0") return "badge-danger";
  if (priority === "p1") return "badge-warning";
  if (priority === "p2") return "badge-info";
  return "";
}

function getRoundBadgeClass(round: number, maxRounds: number) {
  if (round >= maxRounds && maxRounds > 0) return "badge-danger";
  if (round > 0) return "badge-warning";
  return "badge-neutral";
}

export function DashboardBoard({ columns }: DashboardBoardProps) {
  const [selectedItem, setSelectedItem] =
    useState<DrawerWorkItemSummary | null>(null);

  return (
    <>
      <section
        aria-label="Cross-repository Kanban board"
        className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-6"
      >
        {columns.map((col) => (
          <div
            key={col.key}
            className="surface-rail flex min-h-[420px] flex-col rounded-xl p-2"
          >
            <div className="flex items-center justify-between px-2 py-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: col.dotColor }}
                  aria-hidden="true"
                />
                <h2 className="text-xs font-semibold text-[var(--text-primary)]">
                  {col.title}
                </h2>
              </div>
              <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                {col.items.length}
              </span>
            </div>

            <div className="mt-1 flex flex-1 flex-col gap-2">
              {col.items.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-lg px-3 py-8 text-center text-xs text-[var(--text-muted)]">
                  Empty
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
                    className="surface-card-interactive group flex cursor-pointer flex-col gap-2.5 rounded-lg p-3 text-left"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                      <span className="truncate">{item.repoFullName}</span>
                      <span className="shrink-0 tabular-nums">
                        #{item.githubNumber}
                      </span>
                    </div>

                    <div className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
                      {item.title}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="badge-neutral rounded px-1.5 py-0.5 font-mono text-[10px]">
                        {item.kind}
                      </span>

                      {item.assigneeAgent ? (
                        <span className="badge-info rounded px-1.5 py-0.5 font-mono text-[10px]">
                          {item.assigneeAgent}
                        </span>
                      ) : null}

                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${getRoundBadgeClass(
                          item.currentRound,
                          item.maxRounds
                        )}`}
                        title="Automated rework rounds"
                      >
                        {item.currentRound}/{item.maxRounds}
                      </span>

                      {item.priority ? (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${getPriorityBadgeClass(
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
                        className="ml-auto font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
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

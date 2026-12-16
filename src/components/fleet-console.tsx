"use client";

import { useState } from "react";
import {
  FLEET_MODEL_PRESETS,
  FLEET_VARIABLE_NAMES,
  type FleetVariableName,
  isValidModelId,
} from "@/lib/fleet";
import type { FleetRepoRow } from "@/lib/fleet-server";

interface UpgradeRowResult {
  repoId: string;
  fullName: string;
  ok: boolean;
  error: string | null;
}

interface FleetConsoleProps {
  initialRows: FleetRepoRow[];
  installUrl: string | null;
}

export function FleetConsole({ initialRows, installUrl }: FleetConsoleProps) {
  const [rows, setRows] = useState<FleetRepoRow[]>(initialRows);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialRows.map((r) => r.repoId)
  );
  const [variableName, setVariableName] =
    useState<FleetVariableName>("CODEX_ASTRA_MODEL");
  const [modelValue, setModelValue] = useState<string>("gpt-6.3-astra");

  const [refreshing, setRefreshing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [rowResults, setRowResults] = useState<
    Record<string, UpgradeRowResult>
  >({});

  const allSelected =
    rows.length > 0 && selectedIds.length === rows.length;
  const modelValid = isValidModelId(modelValue);

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rows.map((r) => r.repoId));
    }
  }

  function toggleRow(repoId: string) {
    setSelectedIds((prev) =>
      prev.includes(repoId)
        ? prev.filter((id) => id !== repoId)
        : [...prev, repoId]
    );
  }

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/fleet", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        repos?: FleetRepoRow[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.repos) {
        setErrorBanner(data.error ?? "Failed to refresh fleet variables.");
      } else {
        setRows(data.repos);
        setSelectedIds((prev) => {
          const validSet = new Set(data.repos!.map((r) => r.repoId));
          const kept = prev.filter((id) => validSet.has(id));
          return kept.length > 0 ? kept : data.repos!.map((r) => r.repoId);
        });
      }
    } catch {
      setErrorBanner("Network error while refreshing fleet variables.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleApplyUpgrade() {
    if (applying || selectedIds.length === 0 || !modelValid) return;
    setApplying(true);
    setStatusBanner(null);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/fleet/upgrade", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          repoIds: selectedIds,
          variableName,
          modelValue: modelValue.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        succeededCount?: number;
        failedCount?: number;
        results?: UpgradeRowResult[];
      };

      if (!res.ok || !data.ok) {
        setErrorBanner(data.error ?? "Fleet upgrade request failed.");
      } else {
        const resultMap: Record<string, UpgradeRowResult> = {};
        for (const r of data.results ?? []) {
          resultMap[r.repoId] = r;
        }
        setRowResults(resultMap);

        // Optimistically update succeeded cells locally
        setRows((prev) =>
          prev.map((row) => {
            const resItem = resultMap[row.repoId];
            if (resItem?.ok) {
              return {
                ...row,
                variables: {
                  ...row.variables,
                  [variableName]: modelValue.trim(),
                },
                error: null,
              };
            }
            return row;
          })
        );

        setStatusBanner(
          `Applied ${variableName}=${modelValue.trim()} — ${data.succeededCount ?? 0} succeeded, ${data.failedCount ?? 0} failed.`
        );
      }
    } catch {
      setErrorBanner("Network error while applying fleet upgrade.");
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Zero-Key-Custody security banner */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3.5">
        <div className="flex items-center gap-2.5 text-xs text-emerald-100">
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
          <span>
            <strong>Zero-Key-Custody:</strong> Fleet Upgrade reads and writes
            non-sensitive{" "}
            <code className="rounded bg-black/30 px-1 py-0.5">
              GitHub Actions Variables
            </code>{" "}
            only — <strong>Repository Secrets</strong> are never accessed.
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="rounded-lg border border-emerald-400/35 bg-black/30 px-3 py-1.5 font-mono text-xs text-emerald-200 transition hover:border-emerald-300 disabled:opacity-50"
        >
          {refreshing ? "Refreshing…" : "Refresh Variables"}
        </button>
      </section>

      {/* Upgrade configuration panel */}
      <section className="space-y-5 rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5">
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Variable name selector */}
          <div className="space-y-2">
            <span className="block font-mono text-xs uppercase tracking-wider text-slate-400">
              1. Target Actions Variable
            </span>
            <div className="grid grid-cols-2 gap-2">
              {FLEET_VARIABLE_NAMES.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setVariableName(name)}
                  className={`rounded-xl border px-3 py-2 text-left font-mono text-xs transition ${
                    variableName === name
                      ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-100"
                      : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          {/* Model ID input + Apply button */}
          <div className="space-y-2">
            <label
              htmlFor="fleet-model-input"
              className="block font-mono text-xs uppercase tracking-wider text-slate-400"
            >
              2. Target Model ID (preset or custom)
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="fleet-model-input"
                type="text"
                value={modelValue}
                onChange={(e) => setModelValue(e.target.value)}
                placeholder="e.g. gpt-6.3-astra"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={applying || selectedIds.length === 0 || !modelValid}
                onClick={() => void handleApplyUpgrade()}
                className="shrink-0 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-50 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {applying
                  ? "Applying…"
                  : `Apply Fleet Upgrade (${selectedIds.length})`}
              </button>
            </div>
            {!modelValid && modelValue.length > 0 ? (
              <p className="font-mono text-[11px] text-rose-300">
                Invalid model ID. Use 2-80 chars matching{" "}
                <code>^[a-zA-Z0-9._:/-]&#123;2,80&#125;$</code>.
              </p>
            ) : (
              <p className="text-[11px] text-slate-500">
                Updates <code className="text-slate-300">{variableName}</code>{" "}
                across {selectedIds.length} selected repository(ies).
              </p>
            )}
          </div>
        </div>

        {/* Preset catalog */}
        <div className="space-y-2 border-t border-slate-800/80 pt-4">
          <span className="block font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Recommended Model Presets
          </span>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {FLEET_MODEL_PRESETS.map((preset) => {
              const isSelected =
                modelValue.trim() === preset.id &&
                variableName === preset.variableName;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setVariableName(preset.variableName);
                    setModelValue(preset.id);
                  }}
                  className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? "border-cyan-400/70 bg-cyan-500/15"
                      : preset.recommended
                        ? "border-emerald-500/40 bg-emerald-500/5 hover:border-emerald-400/70"
                        : "border-slate-800 bg-slate-900/60 hover:border-slate-600"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-mono text-xs font-semibold text-white">
                        {preset.label}
                      </span>
                      {preset.recommended ? (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-300">
                          Recommended
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] leading-4 text-slate-400">
                      {preset.description}
                    </p>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
                    <span>{preset.provider}</span>
                    <span className="truncate text-cyan-300/80">
                      {preset.variableName}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {statusBanner ? (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 font-mono text-xs text-emerald-200">
          ✓ {statusBanner}
        </div>
      ) : null}
      {errorBanner ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-200">
          {errorBanner}
        </div>
      ) : null}

      {/* Repository variable matrix */}
      {rows.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/60 px-6 py-16 text-center">
          <h2 className="text-base font-semibold text-white">
            No connected repositories yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-slate-400">
            Connect your GitHub repositories first to inspect and bulk-upgrade
            their agent model variables from one place.
          </p>
          {installUrl ? (
            <a
              href={installUrl}
              className="mt-5 inline-flex rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30"
            >
              + Connect GitHub Repos →
            </a>
          ) : null}
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950/75">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
            <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs text-slate-300">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-cyan-400"
              />
              <span>
                Select all ({selectedIds.length}/{rows.length} repositories)
              </span>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-800/80 bg-slate-900/50 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="w-10 px-4 py-3" />
                  <th className="px-4 py-3">Repository</th>
                  {FLEET_VARIABLE_NAMES.map((varName) => (
                    <th key={varName} className="px-4 py-3">
                      {varName}
                    </th>
                  ))}
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono text-xs">
                {rows.map((row) => {
                  const checked = selectedIds.includes(row.repoId);
                  const upgradeRes = rowResults[row.repoId];
                  return (
                    <tr
                      key={row.repoId}
                      className="transition hover:bg-slate-900/40"
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(row.repoId)}
                          aria-label={`Select ${row.fullName}`}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-cyan-400"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-100">
                          {row.fullName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {row.defaultBranch} ·{" "}
                          {row.isPrivate ? "private" : "public"}
                        </div>
                      </td>
                      {FLEET_VARIABLE_NAMES.map((varName) => {
                        const val = row.variables[varName];
                        const isLatest = val === "gpt-6.3-astra";
                        return (
                          <td key={varName} className="px-4 py-3">
                            {val ? (
                              <span
                                className={`inline-block rounded-md border px-2 py-0.5 text-[11px] ${
                                  isLatest
                                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                    : "border-slate-700 bg-slate-900 text-slate-200"
                                }`}
                              >
                                {val}
                              </span>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 text-[11px]">
                        {upgradeRes ? (
                          upgradeRes.ok ? (
                            <span className="text-emerald-300">✓ Updated</span>
                          ) : (
                            <span className="text-rose-300">
                              {upgradeRes.error ?? "Failed"}
                            </span>
                          )
                        ) : row.error ? (
                          <span className="text-amber-300">{row.error}</span>
                        ) : (
                          <span className="text-slate-500">Ready</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

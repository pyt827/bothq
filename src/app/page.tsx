import Link from "next/link";
import { EXPECTED_TABLES_COUNT, getHealthStatus } from "@/lib/health";

export const dynamic = "force-dynamic";

const CORE_TABLES = [
  "User",
  "GithubInstallation",
  "ManagedRepo",
  "WorkItem",
  "AgentRun",
  "ModelCatalog",
  "AlertRule",
  "WebhookDelivery",
] as const;

const BOARD_COLUMNS = [
  "SIGNAL_INBOX",
  "TRIAGE",
  "READY",
  "IN_PROGRESS",
  "IN_REVIEW",
  "NEEDS_HUMAN",
  "DONE",
] as const;

function getDbBadge(db: "connected" | "unconfigured" | "error") {
  if (db === "connected") {
    return {
      label: "Connected (Neon / Postgres)",
      pill: "LIVE · DB CONNECTED",
      dotClass: "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]",
      badgeClass:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
      description:
        "Runtime Prisma 7 pool (@prisma/adapter-pg + pg.Pool) verified against public schema.",
    };
  }
  if (db === "unconfigured") {
    return {
      label: "Unconfigured (Safe Fallback)",
      pill: "STANDBY · DB UNCONFIGURED",
      dotClass: "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.75)]",
      badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
      description:
        "Set DATABASE_URL (or deploy with Vercel + Neon Marketplace) to connect PostgreSQL automatically.",
    };
  }
  return {
    label: "Connection Error",
    pill: "DEGRADED · DB ERROR",
    dotClass: "bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.8)]",
    badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    description:
      "DATABASE_URL is set, but the health probe could not reach PostgreSQL. Check credentials and SSL settings.",
  };
}

export default async function HomePage() {
  const health = await getHealthStatus();
  const dbMeta = getDbBadge(health.db);
  const schemaReady = health.tablesCount >= EXPECTED_TABLES_COUNT;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060a12] text-slate-100">
      {/* Subtle control-plane background grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(14,165,233,0.12),_transparent_55%),linear-gradient(to_right,rgba(148,163,184,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.04)_1px,transparent_1px)] bg-[size:100%_100%,36px_36px,36px_36px]"
      />

      <main className="relative mx-auto flex max-w-5xl flex-col gap-8 px-6 py-10 sm:px-8 lg:py-14">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-300">
              BH
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-lg font-semibold tracking-tight text-white">
                  BotHQ
                </span>
                <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                  Day 1 Control Plane
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Zero-Key-Custody · Agent-Agnostic Multi-Agent Control Plane
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs font-medium ${dbMeta.badgeClass}`}
            >
              <span className={`h-2 w-2 rounded-full ${dbMeta.dotClass}`} />
              {dbMeta.pill}
            </span>
            <Link
              href="/api/health"
              className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              GET /api/health →
            </Link>
          </div>
        </header>

        {/* Hero / Positioning */}
        <section className="space-y-3">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-cyan-400">
            Zero-Key-Custody · Agent-Agnostic
          </p>
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Multi-Agent Control Plane for GitHub Issues &amp; Pull Requests
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
            Coordinate Codex, Claude Code, Gemini CLI, and custom coding agents
            from one board with read/write isolation and a hard 2-round cap.
            User LLM API keys stay strictly in your own CI secrets — never in
            BotHQ&apos;s database.
          </p>
        </section>

        {/* Real-time self-check cards */}
        <section
          aria-label="Live deployment self-check"
          className="grid gap-4 md:grid-cols-3"
        >
          {/* Card 1: Database status */}
          <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5 shadow-lg shadow-black/20">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
                  Database Status
                </span>
                <span
                  className={`h-2.5 w-2.5 rounded-full ${dbMeta.dotClass}`}
                />
              </div>
              <div className="text-xl font-semibold text-white">
                {dbMeta.label}
              </div>
              <p className="text-xs leading-5 text-slate-400">
                {dbMeta.description}
              </p>
            </div>
            <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3 font-mono text-xs text-slate-500">
              <span>state</span>
              <span className="text-slate-200">{health.db}</span>
            </div>
          </article>

          {/* Card 2: Auto-migrated tables */}
          <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5 shadow-lg shadow-black/20">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
                  Auto-Migrated Tables
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${
                    schemaReady
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {schemaReady ? "READY" : "PENDING"}
                </span>
              </div>
              <div className="flex items-baseline gap-2 font-mono">
                <span className="text-3xl font-bold text-white">
                  {health.tablesCount}
                </span>
                <span className="text-sm text-slate-400">
                  / {EXPECTED_TABLES_COUNT} core tables
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1 pt-1" aria-hidden="true">
                {CORE_TABLES.map((tableName, index) => (
                  <div
                    key={tableName}
                    title={tableName}
                    className={`h-1.5 rounded-full ${
                      index < health.tablesCount
                        ? "bg-emerald-400"
                        : "bg-slate-800"
                    }`}
                  />
                ))}
              </div>
              <p className="text-xs leading-5 text-slate-400">
                Created automatically on deploy via{" "}
                <code className="text-slate-300">prisma migrate deploy</code>{" "}
                (excluding internal migration metadata).
              </p>
            </div>
            <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3 font-mono text-xs text-slate-500">
              <span>schema</span>
              <span className="text-slate-200">public (PostgreSQL)</span>
            </div>
          </article>

          {/* Card 3: Runtime mode */}
          <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5 shadow-lg shadow-black/20">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
                  Runtime Mode
                </span>
                <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
                  {health.mode === "cloud" ? "CLOUD RUN" : "SELF-HOST"}
                </span>
              </div>
              <div className="font-mono text-3xl font-bold text-white">
                {health.mode}
              </div>
              <p className="text-xs leading-5 text-slate-400">
                {health.mode === "cloud"
                  ? "Running on managed container track (Dockerfile standalone, 0.0.0.0:8080)."
                  : "Running on zero-CLI self-host track (Vercel + Neon Postgres free tier)."}
              </p>
            </div>
            <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3 font-mono text-xs text-slate-500">
              <span>checked</span>
              <span className="truncate text-slate-300">{health.timestamp}</span>
            </div>
          </article>
        </section>

        {/* Architecture & Schema overview */}
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5">
            <h2 className="font-mono text-xs uppercase tracking-wider text-slate-400">
              Core Schema (8 Business Tables)
            </h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {CORE_TABLES.map((table) => (
                <span
                  key={table}
                  className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 font-mono text-xs text-slate-200"
                >
                  {table}
                </span>
              ))}
            </div>

            <h3 className="mt-6 font-mono text-xs uppercase tracking-wider text-slate-400">
              7-Column Agent Board
            </h3>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {BOARD_COLUMNS.map((col, idx) => (
                <span key={col} className="inline-flex items-center gap-1.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                      col === "NEEDS_HUMAN"
                        ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                        : col === "DONE"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-slate-800 bg-slate-900 text-slate-300"
                    }`}
                  >
                    {col}
                  </span>
                  {idx < BOARD_COLUMNS.length - 1 ? (
                    <span className="text-xs text-slate-600">→</span>
                  ) : null}
                </span>
              ))}
            </div>
          </div>

          {/* Next Steps: Day 2 Onboarding */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-400">
                Next Steps · Day 2 Onboarding
              </h2>
              <span className="font-mono text-[11px] text-slate-500">
                GitHub App Ready
              </span>
            </div>
            <ol className="mt-4 space-y-3.5 text-sm text-slate-300">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/10 font-mono text-xs text-cyan-300">
                  1
                </span>
                <div>
                  <div className="font-medium text-white">
                    Connect your GitHub App
                  </div>
                  <p className="mt-0.5 text-xs leading-5 text-slate-400">
                    Configure{" "}
                    <code className="text-slate-300">GITHUB_APP_ID</code>,{" "}
                    <code className="text-slate-300">
                      GITHUB_APP_PRIVATE_KEY
                    </code>
                    , and{" "}
                    <code className="text-slate-300">GITHUB_WEBHOOK_SECRET</code>{" "}
                    in your deployment environment to register repositories.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/10 font-mono text-xs text-cyan-300">
                  2
                </span>
                <div>
                  <div className="font-medium text-white">
                    Enable Read/Write Isolated Agent Dispatch
                  </div>
                  <p className="mt-0.5 text-xs leading-5 text-slate-400">
                    Add your BYOK model key to GitHub Actions Secrets and label
                    an issue <code className="text-slate-300">agent:plan</code>{" "}
                    (read-only) or{" "}
                    <code className="text-slate-300">agent:implement</code>{" "}
                    (isolated PR branch, max 2 rounds).
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/10 font-mono text-xs text-cyan-300">
                  3
                </span>
                <div>
                  <div className="font-medium text-white">
                    Stream Issues &amp; PRs into SIGNAL_INBOX
                  </div>
                  <p className="mt-0.5 text-xs leading-5 text-slate-400">
                    Once installed on a repository, webhooks populate{" "}
                    <code className="text-slate-300">WebhookDelivery</code>,{" "}
                    <code className="text-slate-300">ManagedRepo</code>, and{" "}
                    <code className="text-slate-300">WorkItem</code>{" "}
                    idempotently.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        {/* Live Health Probe JSON Snapshot */}
        <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
              Live Probe Payload (/api/health)
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              force-dynamic · no-store
            </span>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-slate-800/80 bg-[#050810] p-4 font-mono text-xs leading-6 text-cyan-200">
            {JSON.stringify(health, null, 2)}
          </pre>
        </section>
      </main>
    </div>
  );
}

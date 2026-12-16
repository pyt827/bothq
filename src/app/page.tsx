/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import {
  getMissingGithubConfigKeys,
  isGithubAppConfigured,
} from "@/lib/github-config";
import { EXPECTED_TABLES_COUNT, getHealthStatus } from "@/lib/health";
import { getCurrentUser } from "@/lib/session";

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

function getAuthErrorDetails(code: string): {
  title: string;
  description: string;
} {
  switch (code) {
    case "invalid_state":
      return {
        title: "GitHub sign-in state verification failed",
        description:
          "Your temporary OAuth state cookie was missing, expired, or did not match the callback. Ensure first-party cookies are allowed and retry signing in.",
      };
    case "oauth_denied":
      return {
        title: "GitHub authorization was cancelled",
        description:
          "Sign-in was declined or cancelled on GitHub before completion. You can retry whenever you are ready.",
      };
    case "missing_code":
      return {
        title: "Missing GitHub authorization code",
        description:
          "The OAuth callback arrived without an authorization code. Please start a fresh sign-in request.",
      };
    case "callback_failed":
      return {
        title: "Could not complete GitHub sign-in",
        description:
          "An unexpected error occurred while exchanging your GitHub authorization code or syncing your profile. Please try again.",
      };
    default:
      return {
        title: "GitHub sign-in failed",
        description:
          "Authentication did not complete cleanly. Please retry signing in with GitHub.",
      };
  }
}

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [health, user, params] = await Promise.all([
    getHealthStatus(),
    getCurrentUser(),
    searchParams,
  ]);
  const authErrorCode =
    typeof params.auth_error === "string" ? params.auth_error.trim() : "";
  const authError = authErrorCode ? getAuthErrorDetails(authErrorCode) : null;
  const loggedOut = params.logged_out === "1";
  const signInHref = loggedOut
    ? "/api/auth/github?prompt=select_account"
    : "/api/auth/github";
  const githubConfigured = isGithubAppConfigured();
  const missingKeys = githubConfigured ? [] : getMissingGithubConfigKeys();
  const dbMeta = getDbBadge(health.db);
  const schemaReady = health.tablesCount >= EXPECTED_TABLES_COUNT;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060a12] text-slate-100">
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
                  Control Plane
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

            {githubConfigured ? (
              user ? (
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.login}
                        className="h-5 w-5 rounded-full object-cover"
                      />
                    ) : null}
                    <span className="font-mono text-xs text-slate-200">
                      @{user.login}
                    </span>
                  </div>
                  <a
                    href="/api/auth/github?prompt=select_account"
                    className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
                  >
                    Switch account
                  </a>
                  <Link
                    href="/dashboard"
                    className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-3.5 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/30"
                  >
                    Open Dashboard →
                  </Link>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <a
                    href={signInHref}
                    className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-3.5 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/30"
                  >
                    Sign in with GitHub
                  </a>
                  <a
                    href="/api/auth/github?prompt=select_account"
                    className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
                  >
                    Switch account
                  </a>
                </div>
              )
            ) : (
              <Link
                href="/setup"
                className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 font-mono text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
              >
                Initialize GitHub App (/setup) →
              </Link>
            )}
          </div>
        </header>

        {/* Logged out notice */}
        {loggedOut && !user && !authError ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-5 py-3.5">
            <p className="text-xs text-slate-300">
              You have been signed out. Click{" "}
              <strong className="text-white">Sign in with GitHub</strong> to
              choose a GitHub account.
            </p>
            <a
              href="/api/auth/github?prompt=select_account"
              className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 font-mono text-xs text-cyan-200 transition hover:bg-cyan-500/25"
            >
              Switch account →
            </a>
          </section>
        ) : null}

        {/* Auth Error Alert Banner */}
        {authError ? (
          <section
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 shadow-lg shadow-black/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider text-rose-300">
                    Authentication Error
                  </span>
                  <code className="rounded border border-rose-500/30 bg-rose-950/60 px-1.5 py-0.5 font-mono text-[11px] text-rose-200">
                    {authErrorCode}
                  </code>
                </div>
                <h2 className="text-base font-semibold text-white">
                  {authError.title}
                </h2>
                <p className="max-w-2xl text-xs leading-5 text-rose-100/85">
                  {authError.description}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                {githubConfigured ? (
                  <a
                    href="/api/auth/github"
                    className="rounded-xl border border-rose-400/50 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-50 transition hover:bg-rose-500/30"
                  >
                    Retry Sign in with GitHub →
                  </a>
                ) : null}
                <Link
                  href="/"
                  className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 font-mono text-xs text-slate-300 transition hover:border-slate-500 hover:text-white"
                >
                  Dismiss
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        {/* Hero / Primary Action */}
        <section className="space-y-4">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-cyan-400">
            Zero-Key-Custody · Agent-Agnostic
          </p>
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Multi-Agent Control Plane for GitHub Issues &amp; Pull Requests
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
            Coordinate Codex, Claude Code, Gemini CLI, and custom coding agents
            across repositories with real-time Kanban visibility, Signal Inbox,
            read/write isolation, and a hard 2-round cap. User LLM API keys stay
            strictly in your own CI secrets — never in BotHQ&apos;s database.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {githubConfigured ? (
              user ? (
                <>
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-5 py-2.5 text-sm font-semibold text-cyan-50 transition hover:bg-cyan-500/30"
                  >
                    Open Dashboard →
                  </Link>
                  <Link
                    href="/signals"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:text-white"
                  >
                    Signal Inbox
                  </Link>
                </>
              ) : (
                <>
                  <a
                    href={signInHref}
                    className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-5 py-2.5 text-sm font-semibold text-cyan-50 transition hover:bg-cyan-500/30"
                  >
                    Sign in with GitHub →
                  </a>
                  <a
                    href="/api/auth/github?prompt=select_account"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
                  >
                    Switch account
                  </a>
                </>
              )
            ) : (
              <Link
                href="/setup"
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/20 px-5 py-2.5 text-sm font-semibold text-amber-100 transition hover:bg-amber-500/30"
              >
                Initialize GitHub App (/setup) →
              </Link>
            )}

            <a
              href="/api/health"
              className="rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-2.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              GET /api/health →
            </a>
          </div>
        </section>

        {/* Unconfigured GitHub App setup callout */}
        {!githubConfigured ? (
          <section className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-mono text-xs uppercase tracking-wider text-amber-300">
                  GitHub App Pending Initialization
                </p>
                <h2 className="text-base font-semibold text-white">
                  1-Click GitHub App Setup Ready
                </h2>
                <p className="max-w-2xl text-xs leading-5 text-amber-100/80">
                  GitHub App environment variables are not configured yet (
                  {missingKeys.length} pending). Launch the built-in Manifest
                  wizard to register your app with minimal permissions (
                  <strong className="text-emerald-300">Secrets: No access</strong>
                  ) and generate ready-to-paste env vars.
                </p>
              </div>
              <Link
                href="/setup"
                className="shrink-0 rounded-xl border border-amber-400/50 bg-amber-500/20 px-4 py-2 font-mono text-xs font-semibold text-amber-100 transition hover:bg-amber-500/30"
              >
                Launch /setup Wizard →
              </Link>
            </div>
          </section>
        ) : null}

        {/* Real-time self-check cards */}
        <section
          aria-label="Live deployment self-check"
          className="grid gap-4 md:grid-cols-3"
        >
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

          <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5 shadow-lg shadow-black/20">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
                  Runtime &amp; GitHub App
                </span>
                <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
                  {health.mode === "cloud" ? "CLOUD RUN" : "SELF-HOST"}
                </span>
              </div>
              <div className="font-mono text-3xl font-bold text-white">
                {health.mode}
              </div>
              <p className="text-xs leading-5 text-slate-400">
                {githubConfigured
                  ? "GitHub App active · OAuth login, webhook state machine, and cross-repo sync enabled."
                  : "GitHub App awaiting /setup initialization · safe fallback mode active."}
              </p>
            </div>
            <div className="mt-5 flex items-center justify-between border-t border-slate-800/80 pt-3 font-mono text-xs text-slate-500">
              <span>github app</span>
              <span
                className={
                  githubConfigured ? "text-emerald-300" : "text-amber-300"
                }
              >
                {githubConfigured ? "configured" : "pending /setup"}
              </span>
            </div>
          </article>
        </section>

        {/* Architecture & Schema overview */}
        <section className="rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5">
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h2 className="font-mono text-xs uppercase tracking-wider text-slate-400">
                Core Schema (8 Business Tables)
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {CORE_TABLES.map((table) => (
                  <span
                    key={table}
                    className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 font-mono text-xs text-slate-200"
                  >
                    {table}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h2 className="font-mono text-xs uppercase tracking-wider text-slate-400">
                7-Column Agent Board
              </h2>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {BOARD_COLUMNS.map((col, idx) => (
                  <span key={col} className="inline-flex items-center gap-1.5">
                    <span
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                        col === "NEEDS_HUMAN"
                          ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                          : col === "DONE"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : col === "SIGNAL_INBOX"
                              ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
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

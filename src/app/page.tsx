/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  getMissingGithubConfigKeys,
  isGithubAppConfigured,
} from "@/lib/github-config";
import { EXPECTED_TABLES_COUNT, getHealthStatus } from "@/lib/health";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "BotHQ — Multi-Agent Control Plane for GitHub",
  description:
    "Coordinate Codex, Claude Code, Gemini CLI, and custom agents across GitHub repositories with zero API-key custody.",
};

function getAuthErrorDetails(code: string): {
  title: string;
  description: string;
} {
  switch (code) {
    case "invalid_state":
      return {
        title: "GitHub sign-in state verification failed",
        description:
          "Your temporary OAuth state cookie was missing, expired, or did not match the callback. Ensure first-party cookies are enabled and try again.",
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
          "The OAuth callback arrived without an authorization code. Please start a fresh sign-in.",
      };
    case "callback_failed":
      return {
        title: "Could not complete GitHub sign-in",
        description:
          "An unexpected error occurred while exchanging your authorization code or syncing your account. Please retry.",
      };
    default:
      return {
        title: "GitHub sign-in failed",
        description:
          "Authentication did not complete cleanly. Please retry signing in with GitHub.",
      };
  }
}

const CAPABILITIES = [
  {
    eyebrow: "SECURITY",
    title: "Zero-Key Custody",
    description:
      "BotHQ never requests GitHub Secrets permissions and never persists user LLM API keys. Agents execute inside your own GitHub Actions runners using your own secrets, while BotHQ manages only non-sensitive variables and pull requests.",
  },
  {
    eyebrow: "ORCHESTRATION",
    title: "Agent-Agnostic Control",
    description:
      "Direct Codex, Claude Code, Gemini CLI, or custom agents from one cross-repository board. Inspect live threads, run quick commands, enforce a 2-round automation cap, and bulk-upgrade models across your fleet.",
  },
  {
    eyebrow: "WORKFLOW",
    title: "Signal-to-Ship Loop",
    description:
      "Capture automated intel and traffic reports in the Signal Inbox, promote high-priority signals into scoped Agent Tasks with visual Allowed Files selection, review PRs in real time, and route circuit-breaker alerts to Discord, Slack, or Telegram.",
  },
] as const;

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

  const statusDotColor =
    health.db === "connected"
      ? "var(--success-dot)"
      : health.db === "unconfigured"
        ? "var(--warning-dot)"
        : "var(--danger-dot)";

  const statusSummary =
    health.db === "connected"
      ? `All systems operational · Postgres Connected (${health.tablesCount}/${EXPECTED_TABLES_COUNT})`
      : health.db === "unconfigured"
        ? "Standby mode · Postgres Unconfigured"
        : "Degraded · Postgres Connection Error";

  const modeLabel = health.mode === "cloud" ? "Cloud" : "Self-Host";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Minimal Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--btn-primary-bg)] font-mono text-xs font-semibold text-[var(--btn-primary-fg)]">
              BH
            </span>
            <span className="text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              BotHQ
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <ThemeToggle />

            {githubConfigured ? (
              user ? (
                <>
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.login}
                        className="h-5 w-5 rounded-full object-cover"
                      />
                    ) : null}
                    <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                      @{user.login}
                    </span>
                  </div>
                  <a
                    href="/api/auth/github?prompt=select_account"
                    className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    Switch account
                  </a>
                  <Link
                    href="/dashboard"
                    className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Open Dashboard →
                  </Link>
                </>
              ) : (
                <>
                  <a
                    href="/api/auth/github?prompt=select_account"
                    className="btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    Switch account
                  </a>
                  <a
                    href={signInHref}
                    className="btn-primary rounded-lg px-4 py-1.5 text-xs font-semibold"
                  >
                    Sign in with GitHub
                  </a>
                </>
              )
            ) : (
              <Link
                href="/setup"
                className="btn-primary rounded-lg px-4 py-1.5 text-xs font-semibold"
              >
                Initialize GitHub App →
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-6 py-14 sm:px-8 lg:py-20">
        {/* Notices: Logged out / Auth error / Pending setup */}
        {loggedOut && !user && !authError ? (
          <section className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-5 py-3.5">
            <p className="text-xs text-[var(--text-secondary)]">
              You have been signed out. Click{" "}
              <strong className="text-[var(--text-primary)]">
                Sign in with GitHub
              </strong>{" "}
              to choose a GitHub account.
            </p>
            <a
              href="/api/auth/github?prompt=select_account"
              className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              Switch account →
            </a>
          </section>
        ) : null}

        {authError ? (
          <section
            role="alert"
            className="badge-danger flex flex-wrap items-center justify-between gap-4 rounded-xl px-5 py-4"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold">
                  {authError.title}
                </span>
                <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--danger-fg)]">
                  {authErrorCode}
                </code>
              </div>
              <p className="max-w-2xl text-xs leading-5 opacity-90">
                {authError.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {githubConfigured ? (
                <a
                  href="/api/auth/github"
                  className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  Retry Sign in →
                </a>
              ) : null}
              <Link
                href="/"
                className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                Dismiss
              </Link>
            </div>
          </section>
        ) : null}

        {!githubConfigured ? (
          <section className="badge-warning flex flex-wrap items-center justify-between gap-4 rounded-xl px-5 py-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold">
                GitHub App initialization required ({missingKeys.length} pending
                variables)
              </p>
              <p className="max-w-2xl text-xs leading-5 opacity-90">
                Launch the 1-click GitHub App Manifest wizard to register
                webhooks, OAuth callbacks, and minimal permissions (Secrets: No
                access).
              </p>
            </div>
            <Link
              href="/setup"
              className="btn-primary shrink-0 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              Open Setup Wizard →
            </Link>
          </section>
        ) : null}

        {/* Hero Section */}
        <section className="max-w-3xl space-y-6 pt-2">
          <h1 className="text-4xl font-bold tracking-[-0.025em] text-[var(--text-primary)] sm:text-5xl sm:leading-[1.12]">
            The multi-agent control plane for GitHub engineering teams.
          </h1>
          <p className="max-w-2xl text-base leading-7 text-[var(--text-secondary)] sm:text-lg">
            Monitor issues, pull requests, and coding agents across every
            repository in real time. Dispatch structured tasks, govern rules via
            GitOps PRs, and upgrade model fleets — without ever storing your LLM
            API keys.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {githubConfigured ? (
              user ? (
                <>
                  <Link
                    href="/dashboard"
                    className="btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
                  >
                    Open Dashboard →
                  </Link>
                  <Link
                    href="/repos"
                    className="btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium"
                  >
                    Repository Health
                  </Link>
                </>
              ) : (
                <>
                  <a
                    href={signInHref}
                    className="btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
                  >
                    Sign in with GitHub →
                  </a>
                  <a
                    href="/api/auth/github?prompt=select_account"
                    className="btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium"
                  >
                    Switch account
                  </a>
                </>
              )
            ) : (
              <Link
                href="/setup"
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
              >
                Initialize GitHub App (/setup) →
              </Link>
            )}
          </div>
        </section>

        {/* 3-Column Capability Cards */}
        <section
          aria-label="Core capabilities"
          className="grid gap-5 md:grid-cols-3"
        >
          {CAPABILITIES.map((cap) => (
            <article
              key={cap.title}
              className="surface-card flex flex-col justify-between rounded-2xl p-6"
            >
              <div className="space-y-3">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--accent-fg)]">
                  {cap.eyebrow}
                </p>
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                  {cap.title}
                </h2>
                <p className="text-sm leading-6 text-[var(--text-secondary)]">
                  {cap.description}
                </p>
              </div>
            </article>
          ))}
        </section>
      </main>

      {/* Minimal Single-Line Footer Status Bar */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs text-[var(--text-muted)] sm:px-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: statusDotColor }}
              aria-hidden="true"
            />
            <span className="font-medium text-[var(--text-secondary)] tabular-nums">
              {statusSummary}
            </span>
            <span aria-hidden="true">·</span>
            <span>{modeLabel}</span>
          </div>

          <a
            href="/api/health"
            className="font-mono text-xs text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
          >
            /api/health →
          </a>
        </div>
      </footer>
    </div>
  );
}

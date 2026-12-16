import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  getMissingGithubConfigKeys,
  isGithubAppConfigured,
  resolveBaseUrl,
} from "@/lib/github-config";
import {
  DEFAULT_MANIFEST_APP_NAME,
  MANIFEST_EVENTS,
  MANIFEST_PERMISSIONS,
} from "@/lib/github-manifest";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Setup GitHub App",
  description:
    "Register your BotHQ GitHub App in one click via the official GitHub App Manifest flow with zero Secrets permissions.",
};

export default async function SetupPage() {
  if (isGithubAppConfigured()) {
    notFound();
  }

  const reqHeaders = await headers();
  const baseUrl = resolveBaseUrl(reqHeaders);
  const missingKeys = getMissingGithubConfigKeys();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--btn-primary-bg)] font-mono text-xs font-semibold text-[var(--btn-primary-fg)]"
            >
              BH
            </Link>
            <div>
              <p className="text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                BotHQ Setup Wizard
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                1-Click GitHub App Manifest · Zero-Key-Custody
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              ← Back to Status
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8 sm:px-8 lg:py-12">
        {/* Detected URL + One-click form */}
        <section className="surface-card rounded-2xl p-6">
          <div className="space-y-2">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
              Step 1 · Register GitHub App via Manifest
            </p>
            <h1 className="text-2xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
              Create your BotHQ GitHub App in one click
            </h1>
            <p className="text-sm leading-6 text-[var(--text-secondary)]">
              GitHub will pre-fill every callback URL, webhook URL, minimal
              permission, and event subscription automatically. Once you confirm
              on GitHub, you will be redirected back here to copy the 8
              ready-to-use environment variables.
            </p>
          </div>

          <div className="mt-5 grid gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Detected Base URL</span>
              <span className="font-medium text-[var(--accent-fg)]">
                {baseUrl}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Webhook Endpoint</span>
              <span className="text-[var(--text-primary)]">
                {baseUrl}/api/webhooks/github
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">OAuth Callback</span>
              <span className="text-[var(--text-primary)]">
                {baseUrl}/api/auth/github/callback
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Install Setup URL</span>
              <span className="text-[var(--text-primary)]">
                {baseUrl}/api/github/install/callback
              </span>
            </div>
          </div>

          <form
            method="POST"
            action="/api/setup/start"
            className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end"
          >
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="appName"
                className="block font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
              >
                GitHub App Name (globally unique on GitHub)
              </label>
              <input
                id="appName"
                name="appName"
                type="text"
                required
                maxLength={34}
                defaultValue={DEFAULT_MANIFEST_APP_NAME}
                placeholder="BotHQ Cloud"
                className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                Tip: If &ldquo;BotHQ Cloud&rdquo; is already taken on GitHub,
                customize it (e.g. &ldquo;BotHQ YourName&rdquo;).
              </p>
            </div>
            <button
              type="submit"
              className="btn-primary inline-flex shrink-0 items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold"
            >
              Create GitHub App on GitHub →
            </button>
          </form>
        </section>

        {/* Zero-Key-Custody guarantee + 10 minimal permissions */}
        <section className="surface-card space-y-4 rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Minimal Permission Manifest (10 Scopes)
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Strictly scoped for board sync, webhook status tracking, and
                workflow orchestration.
              </p>
            </div>
            <span className="badge-success inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-xs font-semibold">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: "var(--success-dot)" }}
              />
              Secrets: No access
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {MANIFEST_PERMISSIONS.map((perm) => (
              <div
                key={perm.key}
                className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
              >
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {perm.label}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-4 text-[var(--text-secondary)]">
                    {perm.purpose}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${
                    perm.access === "write" ? "badge-warning" : "badge-neutral"
                  }`}
                >
                  {perm.access}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Subscribed Events:
            </span>
            {MANIFEST_EVENTS.map((event) => (
              <span
                key={event}
                className="badge-neutral rounded-md px-2 py-0.5 font-mono text-[11px]"
              >
                {event}
              </span>
            ))}
          </div>
        </section>

        {/* Current missing env diagnostics */}
        <section className="surface-card rounded-2xl p-5">
          <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] tabular-nums">
            Pending Configuration ({missingKeys.length} keys)
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {missingKeys.map((key) => (
              <code
                key={key}
                className="badge-warning rounded-md px-2 py-0.5 font-mono text-[11px]"
              >
                {key}
              </code>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--text-secondary)]">
            Once all required variables are configured with non-placeholder
            values,{" "}
            <code className="font-mono text-[var(--text-primary)]">/setup</code>{" "}
            and{" "}
            <code className="font-mono text-[var(--text-primary)]">
              /setup/callback
            </code>{" "}
            will automatically lock with HTTP 404.
          </p>
        </section>
      </main>
    </div>
  );
}

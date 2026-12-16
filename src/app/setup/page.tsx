import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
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

export default async function SetupPage() {
  if (isGithubAppConfigured()) {
    notFound();
  }

  const reqHeaders = await headers();
  const baseUrl = resolveBaseUrl(reqHeaders);
  const missingKeys = getMissingGithubConfigKeys();

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060a12] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(14,165,233,0.12),_transparent_55%),linear-gradient(to_right,rgba(148,163,184,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.04)_1px,transparent_1px)] bg-[size:100%_100%,36px_36px,36px_36px]"
      />

      <main className="relative mx-auto flex max-w-4xl flex-col gap-8 px-6 py-10 sm:px-8 lg:py-14">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-300"
            >
              BH
            </Link>
            <div>
              <h1 className="text-lg font-semibold text-white">
                BotHQ GitHub App Setup Wizard
              </h1>
              <p className="text-xs text-slate-400">
                1-Click GitHub App Manifest registration · Zero-Key-Custody
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            ← Back to Status
          </Link>
        </header>

        {/* Detected URL + One-click form */}
        <section className="rounded-2xl border border-cyan-500/30 bg-slate-950/80 p-6 shadow-xl shadow-black/25">
          <div className="space-y-2">
            <span className="font-mono text-xs uppercase tracking-wider text-cyan-400">
              Step 1 · Register GitHub App via Manifest
            </span>
            <h2 className="text-2xl font-semibold text-white">
              Create your BotHQ GitHub App in one click
            </h2>
            <p className="text-sm leading-6 text-slate-400">
              GitHub will pre-fill every callback URL, webhook URL, minimal
              permission, and event subscription automatically. Once you confirm
              on GitHub, you will be redirected back here to copy the 8 ready-to-use
              environment variables.
            </p>
          </div>

          <div className="mt-5 grid gap-3 rounded-xl border border-slate-800/80 bg-[#050810] p-4 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Detected Base URL</span>
              <span className="text-cyan-300">{baseUrl}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Webhook Endpoint</span>
              <span className="text-slate-200">{baseUrl}/api/webhooks/github</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">OAuth Callback</span>
              <span className="text-slate-200">
                {baseUrl}/api/auth/github/callback
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Install Setup URL</span>
              <span className="text-slate-200">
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
                className="block font-mono text-xs uppercase tracking-wider text-slate-400"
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
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-400"
              />
              <p className="text-[11px] text-slate-500">
                Tip: If &ldquo;BotHQ Cloud&rdquo; is already taken on GitHub,
                customize it (e.g. &ldquo;BotHQ YourName&rdquo;).
              </p>
            </div>
            <button
              type="submit"
              className="inline-flex shrink-0 items-center justify-center rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-5 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/30"
            >
              Create GitHub App on GitHub →
            </button>
          </form>
        </section>

        {/* Zero-Key-Custody guarantee + 10 minimal permissions */}
        <section className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-950/70 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-xs uppercase tracking-wider text-slate-400">
                Minimal Permission Manifest (10 Scopes)
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Strictly scoped for board sync, webhook status tracking, and
                workflow orchestration.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Secrets: No access
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {MANIFEST_PERMISSIONS.map((perm) => (
              <div
                key={perm.key}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 p-3"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-100">
                    {perm.label}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-4 text-slate-400">
                    {perm.purpose}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] uppercase ${
                    perm.access === "write"
                      ? "border border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : "border border-slate-700 bg-slate-800 text-slate-300"
                  }`}
                >
                  {perm.access}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-4">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              Subscribed Events:
            </span>
            {MANIFEST_EVENTS.map((event) => (
              <span
                key={event}
                className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300"
              >
                {event}
              </span>
            ))}
          </div>
        </section>

        {/* Current missing env diagnostics */}
        <section className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-5">
          <h3 className="font-mono text-xs uppercase tracking-wider text-slate-400">
            Pending Configuration ({missingKeys.length} keys)
          </h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {missingKeys.map((key) => (
              <code
                key={key}
                className="rounded-md border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-200"
              >
                {key}
              </code>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Once all required variables are configured with non-placeholder
            values, <code className="text-slate-300">/setup</code> and{" "}
            <code className="text-slate-300">/setup/callback</code> will
            automatically lock with HTTP 404.
          </p>
        </section>
      </main>
    </div>
  );
}

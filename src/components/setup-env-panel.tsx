"use client";

import { useState } from "react";

export interface GeneratedEnvEntry {
  key: string;
  value: string;
  sensitive: boolean;
  hint: string;
}

interface SetupEnvPanelProps {
  entries: GeneratedEnvEntry[];
  appHtmlUrl?: string | null;
  appSlug: string;
}

function maskValue(value: string): string {
  if (value.length <= 10) return "••••••••••••";
  return `${value.slice(0, 4)}••••••••••••••••${value.slice(-4)}`;
}

export function SetupEnvPanel({
  entries,
  appHtmlUrl,
  appSlug,
}: SetupEnvPanelProps) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const envBlock = entries
    .map((entry) => {
      const needsQuotes = /[\s#]/.test(entry.value);
      const formatted = needsQuotes ? `"${entry.value}"` : entry.value;
      return `${entry.key}=${formatted}`;
    })
    .join("\n");

  async function copySingle(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  }

  async function copyEnvBlock() {
    try {
      await navigator.clipboard.writeText(envBlock);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2500);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  }

  function toggleReveal(key: string) {
    setRevealed((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="space-y-6">
      <div className="badge-success flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="space-y-1">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider">
            GitHub App Created · Not Stored in Database or Logs
          </p>
          <h1 className="text-xl font-bold tracking-[-0.025em] text-[var(--text-primary)]">
            Copy these 8 environment variables before leaving this page
          </h1>
          <p className="text-xs leading-5">
            BotHQ does not persist these credentials in Postgres. Once you save
            them into Cloud Run or Vercel and redeploy,{" "}
            <code className="rounded border border-[var(--success-border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
              /setup
            </code>{" "}
            will automatically lock and return HTTP 404.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {appHtmlUrl ? (
            <a
              href={appHtmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary rounded-lg px-3 py-2 font-mono text-xs font-medium"
            >
              Open @{appSlug} on GitHub ↗
            </a>
          ) : null}
          <button
            type="button"
            onClick={copyEnvBlock}
            className="btn-primary rounded-lg px-4 py-2 font-mono text-xs font-semibold"
          >
            {copiedAll ? "✓ Copied full .env block" : "Copy full .env block"}
          </button>
        </div>
      </div>

      {/* Individual env entries */}
      <div className="surface-card divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl">
        {entries.map((entry) => {
          const isVisible = !entry.sensitive || Boolean(revealed[entry.key]);
          const displayValue = isVisible ? entry.value : maskValue(entry.value);
          const isCopied = copiedKey === entry.key;

          return (
            <div
              key={entry.key}
              className="flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                    {entry.key}
                  </code>
                  {entry.sensitive ? (
                    <span className="badge-warning rounded px-1.5 py-0.5 font-mono text-[10px] font-medium">
                      SECRET
                    </span>
                  ) : null}
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {entry.hint}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]">
                  <span className="break-all">{displayValue}</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 sm:pl-3">
                {entry.sensitive ? (
                  <button
                    type="button"
                    onClick={() => toggleReveal(entry.key)}
                    className="btn-secondary rounded-lg px-3 py-1.5 font-mono text-xs font-medium"
                  >
                    {isVisible ? "Hide" : "Reveal"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => copySingle(entry.key, entry.value)}
                  className="btn-info-soft rounded-lg px-3 py-1.5 font-mono text-xs font-medium"
                >
                  {isCopied ? "✓ Copied" : "Copy"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Cloud Run & Vercel instructions */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="surface-card rounded-2xl p-5">
          <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
            Google Cloud Run Instructions
          </h2>
          <ol className="mt-3 space-y-2 text-xs leading-5 text-[var(--text-secondary)]">
            <li>
              1. Open{" "}
              <strong className="text-[var(--text-primary)]">
                Cloud Run → your BotHQ service → Edit &amp; deploy new revision
              </strong>
              .
            </li>
            <li>
              2. Under{" "}
              <strong className="text-[var(--text-primary)]">
                Variables &amp; Secrets
              </strong>
              , add all 8 environment variables above (or store the sensitive
              ones in Secret Manager and mount them under the exact same env
              names).
            </li>
            <li>
              3. Click{" "}
              <strong className="text-[var(--text-primary)]">Deploy</strong>.
              Once the revision serves traffic,{" "}
              <code className="font-mono text-[var(--text-primary)]">
                /setup
              </code>{" "}
              returns 404 and{" "}
              <strong className="text-[var(--text-primary)]">
                Sign in with GitHub
              </strong>{" "}
              activates on{" "}
              <code className="font-mono text-[var(--text-primary)]">/</code>.
            </li>
          </ol>
        </div>

        <div className="surface-card rounded-2xl p-5">
          <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Vercel / Local Self-Host Instructions
          </h2>
          <ol className="mt-3 space-y-2 text-xs leading-5 text-[var(--text-secondary)]">
            <li>
              1. On Vercel: open{" "}
              <strong className="text-[var(--text-primary)]">
                Project Settings → Environment Variables
              </strong>
              , click{" "}
              <strong className="text-[var(--text-primary)]">Paste .env</strong>
              , and paste the full copied block above.
            </li>
            <li>
              2. Trigger a redeploy (or restart{" "}
              <code className="font-mono text-[var(--text-primary)]">
                npm run dev
              </code>{" "}
              locally after pasting into{" "}
              <code className="font-mono text-[var(--text-primary)]">.env</code>
              ).
            </li>
            <li>
              3. Visit{" "}
              <code className="font-mono text-[var(--text-primary)]">/</code>{" "}
              and click{" "}
              <strong className="text-[var(--text-primary)]">
                Sign in with GitHub
              </strong>{" "}
              to connect repositories and sync your board.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}

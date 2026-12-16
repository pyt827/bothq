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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-wider text-emerald-300">
            GitHub App Created · Not Stored in Database or Logs
          </p>
          <h2 className="text-lg font-semibold text-white">
            Copy these 8 environment variables before leaving this page
          </h2>
          <p className="text-xs leading-5 text-emerald-100/80">
            BotHQ does not persist these credentials in Postgres. Once you save
            them into Cloud Run or Vercel and redeploy,{" "}
            <code className="rounded bg-black/30 px-1 py-0.5">/setup</code> will
            automatically lock and return HTTP 404.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {appHtmlUrl ? (
            <a
              href={appHtmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-emerald-400/30 bg-black/30 px-3 py-2 font-mono text-xs text-emerald-200 transition hover:border-emerald-300"
            >
              Open @{appSlug} on GitHub ↗
            </a>
          ) : null}
          <button
            type="button"
            onClick={copyEnvBlock}
            className="rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-4 py-2 font-mono text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/30"
          >
            {copiedAll ? "✓ Copied full .env block" : "Copy full .env block"}
          </button>
        </div>
      </div>

      {/* Individual env entries */}
      <div className="divide-y divide-slate-800/80 overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950/80">
        {entries.map((entry) => {
          const isVisible = !entry.sensitive || Boolean(revealed[entry.key]);
          const displayValue = isVisible ? entry.value : maskValue(entry.value);
          const isCopied = copiedKey === entry.key;

          return (
            <div
              key={entry.key}
              className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="font-mono text-xs font-semibold text-cyan-300">
                    {entry.key}
                  </code>
                  {entry.sensitive ? (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      SECRET
                    </span>
                  ) : null}
                  <span className="text-[11px] text-slate-500">
                    {entry.hint}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-800/80 bg-[#050810] px-3 py-2 font-mono text-xs text-slate-200">
                  <span className="break-all">{displayValue}</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 sm:pl-3">
                {entry.sensitive ? (
                  <button
                    type="button"
                    onClick={() => toggleReveal(entry.key)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-slate-500 hover:text-white"
                  >
                    {isVisible ? "Hide" : "Reveal"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => copySingle(entry.key, entry.value)}
                  className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 font-mono text-xs text-cyan-200 transition hover:bg-cyan-500/20"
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
        <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5">
          <h3 className="font-mono text-xs uppercase tracking-wider text-cyan-400">
            Google Cloud Run Instructions
          </h3>
          <ol className="mt-3 space-y-2 text-xs leading-5 text-slate-300">
            <li>
              1. Open <strong>Cloud Run → your BotHQ service → Edit &amp; deploy new revision</strong>.
            </li>
            <li>
              2. Under <strong>Variables &amp; Secrets</strong>, add all 8 environment variables above (or store the sensitive ones in Secret Manager and mount them under the exact same env names).
            </li>
            <li>
              3. Click <strong>Deploy</strong>. Once the revision serves traffic, <code className="text-slate-200">/setup</code> returns 404 and <strong>Sign in with GitHub</strong> activates on <code className="text-slate-200">/</code>.
            </li>
          </ol>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5">
          <h3 className="font-mono text-xs uppercase tracking-wider text-slate-400">
            Vercel / Local Self-Host Instructions
          </h3>
          <ol className="mt-3 space-y-2 text-xs leading-5 text-slate-300">
            <li>
              1. On Vercel: open <strong>Project Settings → Environment Variables</strong>, click <strong>Paste .env</strong>, and paste the full copied block above.
            </li>
            <li>
              2. Trigger a redeploy (or restart <code className="text-slate-200">npm run dev</code> locally after pasting into <code className="text-slate-200">.env</code>).
            </li>
            <li>
              3. Visit <code className="text-slate-200">/</code> and click <strong>Sign in with GitHub</strong> to connect repositories and sync your board.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}

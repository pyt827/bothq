"use client";

import { useState } from "react";
import type { AlertChannel } from "@/lib/alerts";

export interface MaskedAlertRuleView {
  id: string;
  name: string;
  channel: string;
  maskedTarget: string;
  repoId: string | null;
  onNeedsHuman: boolean;
  onRunFailure: boolean;
  onP0Signal: boolean;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AlertsConsoleProps {
  initialRules: MaskedAlertRuleView[];
  telegramServerBotConfigured: boolean;
}

const CHANNEL_GUIDANCE: Record<
  AlertChannel,
  { label: string; placeholder: string; hint: string }
> = {
  discord: {
    label: "Discord Webhook",
    placeholder: "https://discord.com/api/webhooks/1234567890/AbCdEf...",
    hint: "Server Settings → Integrations → Webhooks → Copy Webhook URL (only discord.com / discordapp.com accepted).",
  },
  slack: {
    label: "Slack Incoming Webhook",
    placeholder: "https://hooks.slack.com/services/T00000000/B00000000/XXXX...",
    hint: "Slack App → Incoming Webhooks → Add New Webhook to Workspace (only hooks.slack.com accepted).",
  },
  telegram: {
    label: "Telegram Bot / Chat",
    placeholder: "123456789:AAHxxxYourBotToken:-1001234567890",
    hint: "Paste botToken:chatId (from @BotFather + chat ID) or just numeric chatId when server TELEGRAM_BOT_TOKEN is configured.",
  },
};

export function AlertsConsole({
  initialRules,
  telegramServerBotConfigured,
}: AlertsConsoleProps) {
  const [rules, setRules] = useState<MaskedAlertRuleView[]>(initialRules);
  const [channel, setChannel] = useState<AlertChannel>("discord");
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [onNeedsHuman, setOnNeedsHuman] = useState(true);
  const [onRunFailure, setOnRunFailure] = useState(true);
  const [onP0Signal, setOnP0Signal] = useState(true);

  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guidance = CHANNEL_GUIDANCE[channel];

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          name: name.trim() || undefined,
          channel,
          target: target.trim(),
          onNeedsHuman,
          onRunFailure,
          onP0Signal,
          enabled: true,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rule?: MaskedAlertRuleView;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.rule) {
        setError(data.error ?? "Failed to create alert rule.");
      } else {
        setRules((prev) => [data.rule!, ...prev]);
        setName("");
        setTarget("");
        setNotice(
          `Saved "${data.rule.name}" (${data.rule.channel}). Raw target is masked in UI.`
        );
      }
    } catch {
      setError("Network error while creating alert rule.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(
    rule: MaskedAlertRuleView,
    patch: Partial<
      Pick<
        MaskedAlertRuleView,
        "enabled" | "onNeedsHuman" | "onRunFailure" | "onP0Signal"
      >
    >
  ) {
    if (busyId) return;
    setBusyId(rule.id);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/alerts/${encodeURIComponent(rule.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rule?: MaskedAlertRuleView;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.rule) {
        setError(data.error ?? "Failed to update alert rule.");
      } else {
        setRules((prev) =>
          prev.map((r) => (r.id === rule.id ? data.rule! : r))
        );
      }
    } catch {
      setError("Network error while updating alert rule.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(rule: MaskedAlertRuleView) {
    if (busyId) return;
    setBusyId(rule.id);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/alerts/${encodeURIComponent(rule.id)}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to delete alert rule.");
      } else {
        setRules((prev) => prev.filter((r) => r.id !== rule.id));
        setNotice(`Deleted alert rule "${rule.name}".`);
      }
    } catch {
      setError("Network error while deleting alert rule.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendTest(rule: MaskedAlertRuleView) {
    if (testingId) return;
    setTestingId(rule.id);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/alerts/${encodeURIComponent(rule.id)}/test`,
        {
          method: "POST",
          headers: { Accept: "application/json" },
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        delivered?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Test alert delivery failed.");
      } else {
        setNotice(
          `Test alert delivered to "${rule.name}" (${rule.channel}) successfully.`
        );
      }
    } catch {
      setError("Network error while sending test alert.");
    } finally {
      setTestingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Free-forever zero-cost guarantee banner */}
      <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3.5 text-xs leading-5 text-emerald-100">
        <strong className="text-emerald-300">
          Zero-Cost Circuit-Breaker Alerts (Free Forever):
        </strong>{" "}
        Telegram, Discord, and Slack real-time alerts are included permanently
        on the <strong>Free tier</strong>. Strict anti-SSRF domain allowlisting,
        4-second delivery timeouts, and 15-minute event deduplication keep
        alerts fast and noise-free. Webhook URLs &amp; tokens are always masked
        in responses.
      </section>

      {notice ? (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 font-mono text-xs text-emerald-200">
          ✓ {notice}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      {/* Add new alert rule form */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-950/80 p-5">
        <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-400">
          Add Alert Channel
        </h2>
        <form onSubmit={handleCreateRule} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["discord", "slack", "telegram"] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannel(ch)}
                className={`rounded-xl border px-4 py-2.5 text-left font-mono text-xs transition ${
                  channel === ch
                    ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-100"
                    : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                <div className="font-semibold uppercase">{ch}</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  {CHANNEL_GUIDANCE[ch].label}
                </div>
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="alert-name"
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                Rule Label (optional)
              </label>
              <input
                id="alert-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={`e.g. ${channel.toUpperCase()} Ops`}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500/60"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="alert-target"
                className="block font-mono text-[11px] uppercase tracking-wider text-slate-400"
              >
                {guidance.label} Destination
              </label>
              <input
                id="alert-target"
                type="password"
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={guidance.placeholder}
                autoComplete="off"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500/60"
              />
              <p className="text-[11px] text-slate-500">
                {guidance.hint}
                {channel === "telegram"
                  ? telegramServerBotConfigured
                    ? " (Server TELEGRAM_BOT_TOKEN is active — numeric chatId supported.)"
                    : " (Use botToken:chatId format.)"
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800/80 bg-[#060a12] px-4 py-3">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
              Trigger on:
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={onNeedsHuman}
                onChange={(e) => setOnNeedsHuman(e.target.checked)}
                className="h-4 w-4 accent-rose-400"
              />
              <span>Needs Human / Round Limit</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={onRunFailure}
                onChange={(e) => setOnRunFailure(e.target.checked)}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Workflow Run Failure</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={onP0Signal}
                onChange={(e) => setOnP0Signal(e.target.checked)}
                className="h-4 w-4 accent-cyan-400"
              />
              <span>P0 Signal Report</span>
            </label>

            <button
              type="submit"
              disabled={creating || !target.trim()}
              className="ml-auto rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 font-mono text-xs font-semibold text-cyan-50 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? "Saving…" : "+ Save Alert Rule"}
            </button>
          </div>
        </form>
      </section>

      {/* Configured masked rules list */}
      <section className="space-y-3">
        <h2 className="font-mono text-xs uppercase tracking-wider text-slate-400">
          Configured Alert Channels ({rules.length})
        </h2>

        {rules.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/60 px-6 py-12 text-center text-xs text-slate-400">
            No alert channels configured yet. Add a Discord, Slack, or Telegram
            destination above to get real-time circuit-breaker notifications.
          </div>
        ) : (
          <div className="grid gap-3">
            {rules.map((rule) => (
              <article
                key={rule.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-cyan-200">
                      {rule.channel}
                    </span>
                    <span className="text-sm font-semibold text-white">
                      {rule.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        rule.enabled
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {rule.enabled ? "ACTIVE" : "PAUSED"}
                    </span>
                  </div>

                  <div className="font-mono text-[11px] text-slate-400">
                    Target:{" "}
                    <code className="text-slate-300">{rule.maskedTarget}</code>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === rule.id}
                      onClick={() =>
                        void handleToggle(rule, {
                          onNeedsHuman: !rule.onNeedsHuman,
                        })
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                        rule.onNeedsHuman
                          ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                          : "border-slate-800 bg-slate-900 text-slate-500"
                      }`}
                    >
                      Needs Human
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rule.id}
                      onClick={() =>
                        void handleToggle(rule, {
                          onRunFailure: !rule.onRunFailure,
                        })
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                        rule.onRunFailure
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          : "border-slate-800 bg-slate-900 text-slate-500"
                      }`}
                    >
                      Run Failure
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rule.id}
                      onClick={() =>
                        void handleToggle(rule, {
                          onP0Signal: !rule.onP0Signal,
                        })
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                        rule.onP0Signal
                          ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                          : "border-slate-800 bg-slate-900 text-slate-500"
                      }`}
                    >
                      P0 Signal
                    </button>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testingId === rule.id}
                    onClick={() => void handleSendTest(rule)}
                    className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 font-mono text-xs text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
                  >
                    {testingId === rule.id ? "Sending…" : "Send Test"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === rule.id}
                    onClick={() =>
                      void handleToggle(rule, { enabled: !rule.enabled })
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
                  >
                    {rule.enabled ? "Pause" : "Enable"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === rule.id}
                    onClick={() => void handleDelete(rule)}
                    className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 font-mono text-xs text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

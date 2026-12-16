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
      <section className="badge-success rounded-xl px-5 py-3.5 text-xs leading-5">
        <strong>Zero-Cost Circuit-Breaker Alerts (Free Forever):</strong>{" "}
        Telegram, Discord, and Slack real-time alerts are included permanently
        on the <strong>Free tier</strong>. Strict anti-SSRF domain allowlisting,
        4-second delivery timeouts, and 15-minute event deduplication keep
        alerts fast and noise-free. Webhook URLs &amp; tokens are always masked
        in responses.
      </section>

      {notice ? (
        <div className="badge-success rounded-xl px-4 py-2.5 font-mono text-xs">
          ✓ {notice}
        </div>
      ) : null}

      {error ? (
        <div className="badge-danger rounded-xl px-4 py-2.5 font-mono text-xs">
          {error}
        </div>
      ) : null}

      {/* Add new alert rule form */}
      <section className="surface-card rounded-2xl p-5">
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--accent-fg)]">
          Add Alert Channel
        </h2>
        <form onSubmit={handleCreateRule} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {(["discord", "slack", "telegram"] as const).map((ch) => {
              const active = channel === ch;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`rounded-xl border px-4 py-2.5 text-left transition ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="font-mono text-xs font-semibold uppercase">
                    {ch}
                  </div>
                  <div
                    className={`mt-0.5 text-[11px] ${
                      active
                        ? "text-[var(--accent-fg)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {CHANNEL_GUIDANCE[ch].label}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="alert-name"
                className="block font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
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
                className="input-field w-full rounded-lg px-3.5 py-2 text-xs"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="alert-target"
                className="block font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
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
                className="input-field w-full rounded-lg px-3.5 py-2 font-mono text-xs"
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                {guidance.hint}
                {channel === "telegram"
                  ? telegramServerBotConfigured
                    ? " (Server TELEGRAM_BOT_TOKEN is active — numeric chatId supported.)"
                    : " (Use botToken:chatId format.)"
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Trigger on:
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={onNeedsHuman}
                onChange={(e) => setOnNeedsHuman(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--danger-dot)]"
              />
              <span>Needs Human / Round Limit</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={onRunFailure}
                onChange={(e) => setOnRunFailure(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--warning-dot)]"
              />
              <span>Workflow Run Failure</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={onP0Signal}
                onChange={(e) => setOnP0Signal(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
              <span>P0 Signal Report</span>
            </label>

            <button
              type="submit"
              disabled={creating || !target.trim()}
              className="btn-primary ml-auto rounded-lg px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? "Saving…" : "+ Save Alert Rule"}
            </button>
          </div>
        </form>
      </section>

      {/* Configured masked rules list */}
      <section className="space-y-3">
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] tabular-nums">
          Configured Alert Channels ({rules.length})
        </h2>

        {rules.length === 0 ? (
          <div className="surface-card rounded-2xl px-6 py-12 text-center text-xs text-[var(--text-secondary)]">
            No alert channels configured yet. Add a Discord, Slack, or Telegram
            destination above to get real-time circuit-breaker notifications.
          </div>
        ) : (
          <div className="grid gap-3">
            {rules.map((rule) => (
              <article
                key={rule.id}
                className="surface-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge-info rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase">
                      {rule.channel}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {rule.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                        rule.enabled ? "badge-success" : "badge-neutral"
                      }`}
                    >
                      {rule.enabled ? "ACTIVE" : "PAUSED"}
                    </span>
                  </div>

                  <div className="font-mono text-[11px] text-[var(--text-muted)]">
                    Target:{" "}
                    <code className="text-[var(--text-secondary)]">
                      {rule.maskedTarget}
                    </code>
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
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium transition disabled:opacity-50 ${
                        rule.onNeedsHuman ? "badge-danger" : "badge-neutral"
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
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium transition disabled:opacity-50 ${
                        rule.onRunFailure ? "badge-warning" : "badge-neutral"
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
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium transition disabled:opacity-50 ${
                        rule.onP0Signal ? "badge-info" : "badge-neutral"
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
                    className="btn-info-soft rounded-lg px-3 py-1.5 font-mono text-xs font-medium disabled:opacity-50"
                  >
                    {testingId === rule.id ? "Sending…" : "Send Test"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === rule.id}
                    onClick={() =>
                      void handleToggle(rule, { enabled: !rule.enabled })
                    }
                    className="btn-secondary rounded-lg px-3 py-1.5 font-mono text-xs font-medium disabled:opacity-50"
                  >
                    {rule.enabled ? "Pause" : "Enable"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === rule.id}
                    onClick={() => void handleDelete(rule)}
                    className="btn-danger-soft rounded-lg px-3 py-1.5 font-mono text-xs font-medium disabled:opacity-50"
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

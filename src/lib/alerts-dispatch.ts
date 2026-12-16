import {
  type AlertChannel,
  type AlertTriggerKey,
  deliverAlertNotification,
  isAlertChannel,
  ruleMatchesTrigger,
  shouldSendDedupedAlert,
} from "@/lib/alerts";
import { getDb } from "@/lib/db";
import { resolveBaseUrl } from "@/lib/github-config";

export interface WebhookAlertContext {
  repoId: string;
  repoFullName: string;
  trigger: AlertTriggerKey;
  eventKey: string;
  subject: string;
  reason: string;
  githubUrl: string;
}

export function formatAlertMessage(
  ctx: WebhookAlertContext,
  dashboardUrl: string
): string {
  const headerByTrigger: Record<AlertTriggerKey, string> = {
    NEEDS_HUMAN: "[BotHQ Alert · Needs Human]",
    RUN_FAILED: "[BotHQ Alert · Workflow Failure]",
    P0_SIGNAL: "[BotHQ Alert · P0 Signal]",
  };

  return [
    `${headerByTrigger[ctx.trigger]} ${ctx.repoFullName}`,
    `Item: ${ctx.subject}`,
    `Reason: ${ctx.reason}`,
    `GitHub: ${ctx.githubUrl}`,
    `Dashboard: ${dashboardUrl}`,
  ].join("\n");
}

export async function dispatchAlertsForWebhookEvent(
  ctx: WebhookAlertContext
): Promise<void> {
  try {
    const dedupKey = `${ctx.repoId}:${ctx.trigger}:${ctx.eventKey}`;
    if (!shouldSendDedupedAlert(dedupKey)) {
      return;
    }

    const db = getDb();
    const repo = await db.managedRepo.findUnique({
      where: { id: ctx.repoId },
      include: {
        installation: {
          select: { userId: true },
        },
      },
    });

    const ownerUserId = repo?.installation.userId;
    if (!ownerUserId) return;

    const rules = await db.alertRule.findMany({
      where: {
        userId: ownerUserId,
        isEnabled: true,
        OR: [{ repoId: null }, { repoId: ctx.repoId }],
      },
    });

    const matchingRules = rules.filter((rule) =>
      ruleMatchesTrigger(rule.triggerEvent, ctx.trigger)
    );
    if (matchingRules.length === 0) return;

    const baseUrl = resolveBaseUrl(null);
    const dashboardUrl = `${baseUrl}/dashboard`;
    const message = formatAlertMessage(ctx, dashboardUrl);

    await Promise.allSettled(
      matchingRules.map(async (rule) => {
        if (!isAlertChannel(rule.channel)) return;
        await deliverAlertNotification(
          rule.channel as AlertChannel,
          rule.target,
          message
        );
      })
    );
  } catch {
    // Strictly isolated: alert dispatch must never disrupt or fail webhook processing
  }
}

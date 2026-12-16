import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { dispatchAlertsForWebhookEvent } from "@/lib/alerts-dispatch";
import {
  extractPriority,
  extractSignalType,
  normalizeLabelNames,
} from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import type {
  GithubInstallationRecord,
  GithubIssueOrPrRecord,
  GithubPullRequestRecord,
  GithubRepositoryRecord,
  GithubWorkflowRunRecord,
} from "@/lib/github-app";
import { getGithubAppConfig } from "@/lib/github-config";
import {
  deactivateRemovedReposForInstallation,
  upsertAgentRunFromWorkflowRun,
  upsertGithubInstallationRecord,
  upsertManagedRepoRecord,
  upsertWorkItemFromIssueOrPr,
  upsertWorkItemFromPullRequest,
} from "@/lib/sync";
import {
  extractAgentRoundFromComment,
  verifyGithubWebhookSignature,
} from "@/lib/webhook";

export const dynamic = "force-dynamic";

interface WebhookRepoFragment {
  id: number;
  name: string;
  full_name: string;
  private?: boolean;
  default_branch?: string | null;
  owner?: { login?: string };
}

interface WebhookPayload {
  action?: string;
  label?: { name?: string };
  installation?: GithubInstallationRecord;
  repositories?: WebhookRepoFragment[];
  repositories_added?: WebhookRepoFragment[];
  repositories_removed?: WebhookRepoFragment[];
  repository?: WebhookRepoFragment;
  issue?: GithubIssueOrPrRecord;
  comment?: { body?: string | null };
  pull_request?: GithubPullRequestRecord;
  workflow_run?: GithubWorkflowRunRecord;
}

function toRepoRecord(fragment: WebhookRepoFragment): GithubRepositoryRecord {
  const [fallbackOwner, fallbackName] = fragment.full_name.split("/");
  return {
    id: fragment.id,
    name: fragment.name || fallbackName || "",
    full_name: fragment.full_name,
    private: Boolean(fragment.private),
    default_branch: fragment.default_branch ?? "main",
    owner: {
      login: fragment.owner?.login || fallbackOwner || "",
    },
  };
}

async function resolveManagedRepoForEvent(payload: WebhookPayload) {
  if (!payload.repository) return null;
  const db = getDb();
  const existing = await db.managedRepo.findUnique({
    where: { githubRepoId: BigInt(payload.repository.id) },
    include: { installation: { select: { suspendedAt: true } } },
  });
  if (existing) {
    return existing.isActive && !existing.installation.suspendedAt
      ? existing
      : null;
  }

  if (payload.installation?.id) {
    const installation = await db.githubInstallation.findUnique({
      where: { installationId: BigInt(payload.installation.id) },
    });
    if (installation && !installation.suspendedAt) {
      return upsertManagedRepoRecord(
        installation.id,
        toRepoRecord(payload.repository),
        true
      );
    }
  }

  return null;
}

async function processWebhookEvent(event: string, payload: WebhookPayload) {
  const db = getDb();

  if (event === "installation" && payload.installation) {
    const inst = payload.installation;
    const action = payload.action ?? "";

    if (action === "deleted") {
      const existing = await db.githubInstallation.findUnique({
        where: { installationId: BigInt(inst.id) },
      });
      if (existing) {
        await db.managedRepo.updateMany({
          where: { installationId: existing.id },
          data: { isActive: false },
        });
        await db.githubInstallation.update({
          where: { id: existing.id },
          data: { suspendedAt: new Date() },
        });
      }
      return;
    }

    const saved = await upsertGithubInstallationRecord({
      ...inst,
      suspended_at:
        action === "suspend"
          ? new Date().toISOString()
          : action === "unsuspend"
            ? null
            : inst.suspended_at,
    });

    if (Array.isArray(payload.repositories)) {
      for (const repo of payload.repositories) {
        await upsertManagedRepoRecord(saved.id, toRepoRecord(repo), true);
      }
    }
    return;
  }

  if (event === "installation_repositories" && payload.installation) {
    const saved = await upsertGithubInstallationRecord(payload.installation);
    for (const added of payload.repositories_added ?? []) {
      await upsertManagedRepoRecord(saved.id, toRepoRecord(added), true);
    }
    const removedIds = (payload.repositories_removed ?? []).map((r) => r.id);
    if (removedIds.length > 0) {
      await deactivateRemovedReposForInstallation(saved.id, removedIds);
    }
    return;
  }

  if (event === "issues" && payload.issue) {
    const repo = await resolveManagedRepoForEvent(payload);
    if (!repo) return;
    await upsertWorkItemFromIssueOrPr(repo.id, payload.issue);

    const action = payload.action ?? "";
    const addedLabel = payload.label?.name?.trim().toLowerCase() ?? "";
    const normalized = normalizeLabelNames(payload.issue.labels ?? []);
    const labelSet = new Set(normalized.map((l) => l.toLowerCase()));

    const isNeedsHumanAdded =
      (action === "labeled" &&
        (addedLabel === "status:needs-human" ||
          addedLabel === "agent:round-limit")) ||
      (action === "opened" &&
        (labelSet.has("status:needs-human") ||
          labelSet.has("agent:round-limit")));

    if (isNeedsHumanAdded) {
      await dispatchAlertsForWebhookEvent({
        repoId: repo.id,
        repoFullName: repo.fullName,
        trigger: "NEEDS_HUMAN",
        eventKey: `issue-${payload.issue.number}`,
        subject: `#${payload.issue.number} ${payload.issue.title}`,
        reason:
          addedLabel === "agent:round-limit" ||
          labelSet.has("agent:round-limit")
            ? "Reached automated round limit (agent:round-limit)"
            : "Escalated to human maintainer (status:needs-human)",
        githubUrl: payload.issue.html_url,
      });
    }

    const signalType = extractSignalType(labelSet);
    const priority = extractPriority(labelSet);
    if (
      (action === "opened" || action === "labeled") &&
      signalType !== null &&
      priority === "p0"
    ) {
      await dispatchAlertsForWebhookEvent({
        repoId: repo.id,
        repoFullName: repo.fullName,
        trigger: "P0_SIGNAL",
        eventKey: `signal-${payload.issue.number}`,
        subject: `#${payload.issue.number} ${payload.issue.title}`,
        reason: `Critical P0 ${signalType} signal detected`,
        githubUrl: payload.issue.html_url,
      });
    }
    return;
  }

  if (event === "issue_comment" && payload.issue) {
    const repo = await resolveManagedRepoForEvent(payload);
    if (!repo) return;
    const saved = await upsertWorkItemFromIssueOrPr(repo.id, payload.issue);
    const commentRound = extractAgentRoundFromComment(payload.comment?.body);
    if (commentRound > saved.currentRound) {
      await db.workItem.update({
        where: { id: saved.id },
        data: {
          currentRound: commentRound,
          lastSyncedAt: new Date(),
        },
      });
    }
    return;
  }

  if (
    (event === "pull_request" || event === "pull_request_review") &&
    payload.pull_request
  ) {
    const repo = await resolveManagedRepoForEvent(payload);
    if (!repo) return;
    await upsertWorkItemFromPullRequest(repo.id, payload.pull_request);

    if (event === "pull_request") {
      const action = payload.action ?? "";
      const addedLabel = payload.label?.name?.trim().toLowerCase() ?? "";
      const normalized = normalizeLabelNames(payload.pull_request.labels ?? []);
      const labelSet = new Set(normalized.map((l) => l.toLowerCase()));

      if (
        (action === "labeled" &&
          (addedLabel === "status:needs-human" ||
            addedLabel === "agent:round-limit")) ||
        (action === "opened" &&
          (labelSet.has("status:needs-human") ||
            labelSet.has("agent:round-limit")))
      ) {
        await dispatchAlertsForWebhookEvent({
          repoId: repo.id,
          repoFullName: repo.fullName,
          trigger: "NEEDS_HUMAN",
          eventKey: `pr-${payload.pull_request.number}`,
          subject: `PR #${payload.pull_request.number} ${payload.pull_request.title}`,
          reason:
            addedLabel === "agent:round-limit" ||
            labelSet.has("agent:round-limit")
              ? "PR reached automated round limit (agent:round-limit)"
              : "PR escalated to human review (status:needs-human)",
          githubUrl: payload.pull_request.html_url,
        });
      }
    }
    return;
  }

  if (event === "workflow_run" && payload.workflow_run) {
    const repo = await resolveManagedRepoForEvent(payload);
    if (!repo) return;
    await upsertAgentRunFromWorkflowRun(repo.id, payload.workflow_run);

    if (
      payload.action === "completed" &&
      payload.workflow_run.conclusion?.toLowerCase() === "failure"
    ) {
      const runName =
        payload.workflow_run.display_title ||
        payload.workflow_run.name ||
        `Run #${payload.workflow_run.id}`;
      await dispatchAlertsForWebhookEvent({
        repoId: repo.id,
        repoFullName: repo.fullName,
        trigger: "RUN_FAILED",
        eventKey: `run-${payload.workflow_run.name ?? payload.workflow_run.id}`,
        subject: runName,
        reason: `Workflow run failed on branch ${payload.workflow_run.head_branch ?? "unknown"}`,
        githubUrl: payload.workflow_run.html_url,
      });
    }
  }
}

export async function POST(request: Request) {
  const config = getGithubAppConfig();
  if (!config) {
    return NextResponse.json(
      { ok: false, error: "GitHub App is not configured" },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifyGithubWebhookSignature(rawBody, signature, config.webhookSecret)) {
    return NextResponse.json(
      { ok: false, error: "Invalid webhook signature" },
      { status: 401 }
    );
  }

  const deliveryId = request.headers.get("x-github-delivery")?.trim() ?? "";
  const event = request.headers.get("x-github-event")?.trim() ?? "";

  if (!deliveryId || !event) {
    return NextResponse.json(
      { ok: false, error: "Missing GitHub webhook headers" },
      { status: 400 }
    );
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const db = getDb();

  const existing = await db.webhookDelivery.findUnique({
    where: { deliveryId },
    select: { id: true, status: true },
  });

  if (existing && existing.status === "processed") {
    return NextResponse.json(
      { ok: true, deduplicated: true, deliveryId, event },
      { status: 200 }
    );
  }

  let deliveryRecordId: string;
  if (existing) {
    deliveryRecordId = existing.id;
  } else {
    try {
      const created = await db.webhookDelivery.create({
        data: {
          deliveryId,
          event,
          action: payload.action ?? null,
          repoFullName: payload.repository?.full_name ?? null,
          signatureValid: true,
          status: "received",
          payload: payload as unknown as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      deliveryRecordId = created.id;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return NextResponse.json(
          { ok: true, deduplicated: true, deliveryId, event },
          { status: 200 }
        );
      }
      throw error;
    }
  }

  try {
    await processWebhookEvent(event, payload);

    await db.webhookDelivery.update({
      where: { id: deliveryRecordId },
      data: {
        status: "processed",
        processedAt: new Date(),
        errorMessage: null,
      },
    });

    // Lightweight 7-day retention cleanup (cost guardrail; never fails webhook delivery)
    try {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      await db.webhookDelivery.deleteMany({
        where: {
          receivedAt: { lt: sevenDaysAgo },
        },
      });
    } catch {
      // Ignore non-critical cleanup failure
    }

    return NextResponse.json(
      { ok: true, deduplicated: false, deliveryId, event },
      { status: 200 }
    );
  } catch (error) {
    const safeError =
      error instanceof Error ? error.message.slice(0, 500) : "Webhook error";
    await db.webhookDelivery.update({
      where: { id: deliveryRecordId },
      data: {
        status: "failed",
        errorMessage: safeError,
      },
    });

    return NextResponse.json(
      { ok: false, error: "Failed to process webhook event" },
      { status: 500 }
    );
  }
}

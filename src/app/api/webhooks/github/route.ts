import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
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
    return;
  }

  if (event === "workflow_run" && payload.workflow_run) {
    const repo = await resolveManagedRepoForEvent(payload);
    if (!repo) return;
    await upsertAgentRunFromWorkflowRun(repo.id, payload.workflow_run);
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

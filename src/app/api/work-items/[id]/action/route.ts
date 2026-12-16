import { NextResponse } from "next/server";
import {
  findOwnedWorkItem,
  NO_STORE_HEADERS,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import { mapWorkItemToBoard, rankToPriority } from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import {
  addIssueLabels,
  createIssueComment,
  getInstallationAccessToken,
  GithubApiError,
  mergePullRequest,
  removeIssueLabel,
  updateIssueState,
} from "@/lib/github-app";
import { planWorkItemAction } from "@/lib/work-item-actions";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const workItem = await findOwnedWorkItem(id, auth.user.id);
  if (!workItem) {
    return NextResponse.json(
      { ok: false, error: "Work item not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let bodyPayload: {
    action?: unknown;
    agent?: unknown;
    instruction?: unknown;
  };
  try {
    bodyPayload = (await request.json()) as typeof bodyPayload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const currentLabels = Array.isArray(workItem.labels)
    ? (workItem.labels as Array<string | { name?: string | null }>)
    : [];

  const planned = planWorkItemAction({
    action: bodyPayload.action,
    kind: workItem.kind,
    state: workItem.state,
    currentLabels,
    agent: bodyPayload.agent,
    instruction: bodyPayload.instruction,
  });

  if (!planned.ok) {
    return NextResponse.json(
      { ok: false, error: planned.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { plan } = planned;

  try {
    const token = await getInstallationAccessToken(
      workItem.repo.installation.installationId
    );
    const { owner, name } = workItem.repo;
    const num = workItem.githubNumber;

    let createdComment: {
      id: number;
      body: string;
      htmlUrl: string;
      createdAt: string;
      updatedAt: string;
      authorLogin: string;
      authorAvatarUrl: string | null;
      isBot: boolean;
    } | null = null;

    if (plan.performSquashMerge) {
      try {
        await mergePullRequest(token, owner, name, num, {
          commitTitle: `${workItem.title} (#${num})`,
        });
      } catch (mergeError) {
        if (
          mergeError instanceof GithubApiError &&
          (mergeError.status === 405 || mergeError.status === 409)
        ) {
          return NextResponse.json(
            {
              ok: false,
              error:
                mergeError.detail ||
                "Pull Request cannot be squash-merged right now (merge conflict or required status checks pending).",
            },
            { status: 409, headers: NO_STORE_HEADERS }
          );
        }
        throw mergeError;
      }
    } else {
      for (const labelToRemove of plan.labelsToRemove) {
        await removeIssueLabel(token, owner, name, num, labelToRemove);
      }
      if (plan.labelsToAdd.length > 0) {
        await addIssueLabels(token, owner, name, num, plan.labelsToAdd);
      }
      if (plan.nextState) {
        await updateIssueState(token, owner, name, num, plan.nextState);
      }
      if (plan.commentBody) {
        const comment = await createIssueComment(
          token,
          owner,
          name,
          num,
          plan.commentBody
        );
        const authorLogin = comment.user?.login ?? auth.user.login;
        createdComment = {
          id: comment.id,
          body: comment.body,
          htmlUrl: comment.html_url,
          createdAt: comment.created_at,
          updatedAt: comment.updated_at,
          authorLogin,
          authorAvatarUrl: comment.user?.avatar_url ?? null,
          isBot:
            comment.user?.type?.toLowerCase() === "bot" ||
            authorLogin.toLowerCase().endsWith("[bot]"),
        };
      }
    }

    const mapped = mapWorkItemToBoard({
      kind: workItem.kind,
      state: plan.projectedState,
      merged: plan.projectedMerged,
      labels: plan.projectedLabels,
    });

    const needsHumanReason =
      mapped.column === "NEEDS_HUMAN"
        ? mapped.normalizedLabels.some(
            (l) => l.toLowerCase() === "agent:round-limit"
          )
          ? "Reached max automated agent rounds"
          : "Escalated via status:needs-human"
        : null;

    const db = getDb();
    const updated = await db.workItem.update({
      where: { id: workItem.id },
      data: {
        state: plan.projectedState,
        column: mapped.column,
        priority: mapped.priorityRank,
        assigneeAgent: mapped.assignedAgent,
        labels: mapped.normalizedLabels,
        currentRound: mapped.reworkRound,
        needsHumanReason,
        lastSyncedAt: new Date(),
      },
    });

    return NextResponse.json(
      {
        ok: true,
        action: plan.action,
        workItem: {
          id: updated.id,
          state: updated.state,
          column: updated.column,
          priority: rankToPriority(updated.priority),
          assigneeAgent: updated.assigneeAgent,
          labels: mapped.normalizedLabels,
          currentRound: updated.currentRound,
          maxRounds: updated.maxRounds,
        },
        comment: createdComment,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const status = error instanceof GithubApiError ? error.status : 502;
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof GithubApiError
            ? error.message
            : "Failed to execute action on GitHub.",
      },
      {
        status: status >= 400 && status < 500 ? status : 502,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}

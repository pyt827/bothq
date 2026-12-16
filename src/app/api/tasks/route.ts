import { NextResponse } from "next/server";
import {
  findOwnedWorkItem,
  NO_STORE_HEADERS,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import { rankToPriority } from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import {
  createIssue,
  createIssueComment,
  getInstallationAccessToken,
  GithubApiError,
} from "@/lib/github-app";
import { upsertWorkItemFromIssueOrPr } from "@/lib/sync";
import { buildStructuredTaskPayload } from "@/lib/task-composer";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  let rawBody: {
    repoId?: unknown;
    title?: unknown;
    description?: unknown;
    targetFiles?: unknown;
    acceptanceCriteria?: unknown;
    agent?: unknown;
    priority?: unknown;
    dispatchImmediately?: unknown;
    sourceSignalId?: unknown;
  };
  try {
    rawBody = (await request.json()) as typeof rawBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const repoId =
    typeof rawBody.repoId === "string" ? rawBody.repoId.trim() : "";
  if (!repoId) {
    return NextResponse.json(
      { ok: false, error: "Target repository is required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const db = getDb();
  const repo = await db.managedRepo.findFirst({
    where: {
      id: repoId,
      isActive: true,
      installation: {
        userId: auth.user.id,
        suspendedAt: null,
      },
    },
    include: {
      installation: true,
    },
  });

  if (!repo) {
    return NextResponse.json(
      { ok: false, error: "Target repository not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let sourceSignal = null as Awaited<ReturnType<typeof findOwnedWorkItem>>;
  if (
    typeof rawBody.sourceSignalId === "string" &&
    rawBody.sourceSignalId.trim()
  ) {
    sourceSignal = await findOwnedWorkItem(
      rawBody.sourceSignalId.trim(),
      auth.user.id
    );
    if (!sourceSignal) {
      return NextResponse.json(
        { ok: false, error: "Source signal not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }
  }

  const built = buildStructuredTaskPayload({
    title: rawBody.title,
    description: rawBody.description,
    targetFiles: rawBody.targetFiles,
    acceptanceCriteria: rawBody.acceptanceCriteria,
    agent: rawBody.agent,
    priority: rawBody.priority,
    dispatchImmediately: rawBody.dispatchImmediately,
    sourceSignal: sourceSignal
      ? {
          githubNumber: sourceSignal.githubNumber,
          title: sourceSignal.title,
          htmlUrl: sourceSignal.htmlUrl,
        }
      : null,
  });

  if (!built.ok) {
    return NextResponse.json(
      { ok: false, error: built.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const token = await getInstallationAccessToken(
      repo.installation.installationId
    );
    const createdIssue = await createIssue(token, repo.owner, repo.name, {
      title: built.payload.title,
      body: built.payload.body,
      labels: built.payload.labels,
    });

    const saved = await upsertWorkItemFromIssueOrPr(repo.id, createdIssue);

    // Leave audit-trail back-reference on original Signal Issue when promoted
    if (sourceSignal) {
      try {
        const signalToken =
          sourceSignal.repo.installation.installationId ===
          repo.installation.installationId
            ? token
            : await getInstallationAccessToken(
                sourceSignal.repo.installation.installationId
              );
        const taskRef =
          sourceSignal.repoId === repo.id
            ? `#${createdIssue.number}`
            : `${repo.fullName}#${createdIssue.number}`;
        await createIssueComment(
          signalToken,
          sourceSignal.repo.owner,
          sourceSignal.repo.name,
          sourceSignal.githubNumber,
          `Promoted to Agent Task ${taskRef} (${createdIssue.html_url}) via BotHQ Control Plane.`
        );
      } catch {
        // Non-blocking audit comment failure should not fail task dispatch
      }
    }

    return NextResponse.json(
      {
        ok: true,
        issueNumber: createdIssue.number,
        issueUrl: createdIssue.html_url,
        workItem: {
          id: saved.id,
          repoId: saved.repoId,
          repoFullName: repo.fullName,
          kind: saved.kind,
          githubNumber: saved.githubNumber,
          title: saved.title,
          state: saved.state,
          column: saved.column,
          priority: rankToPriority(saved.priority),
          assigneeAgent: saved.assigneeAgent,
          htmlUrl: saved.htmlUrl,
          currentRound: saved.currentRound,
          maxRounds: saved.maxRounds,
        },
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const status = error instanceof GithubApiError ? error.status : 502;
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof GithubApiError
            ? error.message
            : "Failed to create GitHub issue.",
      },
      {
        status: status >= 400 && status < 500 ? status : 502,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}

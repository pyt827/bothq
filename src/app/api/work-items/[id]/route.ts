import { NextResponse } from "next/server";
import {
  findOwnedWorkItem,
  NO_STORE_HEADERS,
  verifyReadApiAuth,
} from "@/lib/auth-guards";
import { rankToPriority } from "@/lib/board-mapper";
import {
  getInstallationAccessToken,
  getIssueOrPrThread,
  GithubApiError,
} from "@/lib/github-app";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await verifyReadApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json(
      { ok: false, error: "Missing work item ID" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const workItem = await findOwnedWorkItem(id, auth.user.id);
  if (!workItem) {
    return NextResponse.json(
      { ok: false, error: "Work item not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let thread: {
    body: string | null;
    state: string;
    labels: string[];
    comments: Array<{
      id: number;
      body: string;
      htmlUrl: string;
      createdAt: string;
      updatedAt: string;
      authorLogin: string;
      authorAvatarUrl: string | null;
      isBot: boolean;
    }>;
    pullRequest: {
      merged: boolean;
      draft: boolean;
      mergeable: boolean | null;
      mergeableState: string | null;
      headBranch: string | null;
      baseBranch: string | null;
    } | null;
  } | null = null;
  let githubError: string | null = null;

  try {
    const token = await getInstallationAccessToken(
      workItem.repo.installation.installationId
    );
    const live = await getIssueOrPrThread(
      token,
      workItem.repo.owner,
      workItem.repo.name,
      workItem.githubNumber
    );

    const liveLabels = live.issue.labels
      .map((l) => (typeof l === "string" ? l : l.name ?? ""))
      .filter(Boolean);

    thread = {
      body: live.issue.body ?? null,
      state: live.issue.state,
      labels: liveLabels,
      comments: live.comments.map((c) => {
        const login = c.user?.login ?? "unknown";
        const isBot =
          c.user?.type?.toLowerCase() === "bot" ||
          login.toLowerCase().endsWith("[bot]") ||
          /\b(codex|claude|gemini|bothq)\b/i.test(login);
        return {
          id: c.id,
          body: c.body,
          htmlUrl: c.html_url,
          createdAt: c.created_at,
          updatedAt: c.updated_at,
          authorLogin: login,
          authorAvatarUrl: c.user?.avatar_url ?? null,
          isBot,
        };
      }),
      pullRequest: live.pullRequest
        ? {
            merged: Boolean(
              live.pullRequest.merged || live.pullRequest.merged_at
            ),
            draft: Boolean(live.pullRequest.draft),
            mergeable: live.pullRequest.mergeable ?? null,
            mergeableState: live.pullRequest.mergeable_state ?? null,
            headBranch: live.pullRequest.head?.ref ?? workItem.headBranch,
            baseBranch: live.pullRequest.base?.ref ?? workItem.baseBranch,
          }
        : null,
    };
  } catch (error) {
    githubError =
      error instanceof GithubApiError
        ? `Unable to load live GitHub thread (HTTP ${error.status}).`
        : "Unable to load live GitHub thread right now.";
  }

  return NextResponse.json(
    {
      ok: true,
      workItem: {
        id: workItem.id,
        kind: workItem.kind,
        githubNumber: workItem.githubNumber,
        title: workItem.title,
        body: thread?.body ?? workItem.body,
        state: thread?.state ?? workItem.state,
        column: workItem.column,
        priority: rankToPriority(workItem.priority),
        authorLogin: workItem.authorLogin,
        assigneeAgent: workItem.assigneeAgent,
        labels:
          thread?.labels ??
          (Array.isArray(workItem.labels) ? workItem.labels : []),
        htmlUrl: workItem.htmlUrl,
        headBranch: thread?.pullRequest?.headBranch ?? workItem.headBranch,
        baseBranch: thread?.pullRequest?.baseBranch ?? workItem.baseBranch,
        currentRound: workItem.currentRound,
        maxRounds: workItem.maxRounds,
        needsHumanReason: workItem.needsHumanReason,
        updatedAt: workItem.updatedAt.toISOString(),
        lastSyncedAt: workItem.lastSyncedAt?.toISOString() ?? null,
      },
      repo: {
        id: workItem.repo.id,
        owner: workItem.repo.owner,
        name: workItem.repo.name,
        fullName: workItem.repo.fullName,
      },
      agentRuns: workItem.agentRuns.map((run) => ({
        id: run.id,
        agentProvider: run.agentProvider,
        round: run.round,
        mode: run.mode,
        status: run.status,
        githubRunId: run.githubRunId?.toString() ?? null,
        githubRunUrl: run.githubRunUrl,
        summary: run.summary,
        startedAt: run.startedAt?.toISOString() ?? null,
        finishedAt: run.finishedAt?.toISOString() ?? null,
      })),
      comments: thread?.comments ?? [],
      pullRequest: thread?.pullRequest ?? null,
      githubError,
      fetchedAt: new Date().toISOString(),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

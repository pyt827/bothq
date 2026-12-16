import { WorkItemKind } from "@prisma/client";
import { mapWorkItemToBoard } from "@/lib/board-mapper";
import { getDb } from "@/lib/db";
import {
  getAppInstallation,
  getRepoCollaboratorPermission,
  type GithubInstallationRecord,
  type GithubIssueOrPrRecord,
  type GithubPullRequestRecord,
  type GithubRepositoryRecord,
  type GithubWorkflowRunRecord,
  listInstallationRepos,
  listRepoIssuesAndPrs,
  listRepoPullRequests,
  listRepoWorkflowRuns,
} from "@/lib/github-app";

export interface RepoSyncSummary {
  repoId: string;
  fullName: string;
  workItemsSynced: number;
  agentRunsSynced: number;
  syncedAt: string;
}

export interface InstallationSyncSummary {
  installationDbId: string;
  installationId: string;
  reposCount: number;
  repoSummaries: RepoSyncSummary[];
}

export function mapWorkflowRunStatus(
  status?: string | null,
  conclusion?: string | null
): string {
  const normalizedStatus = status?.toLowerCase() ?? "queued";
  if (normalizedStatus !== "completed") {
    return normalizedStatus === "in_progress" ? "running" : "queued";
  }
  const normalizedConclusion = conclusion?.toLowerCase() ?? "";
  if (normalizedConclusion === "success") return "succeeded";
  if (normalizedConclusion === "cancelled") return "cancelled";
  return "failed";
}

export function inferAgentProviderFromWorkflow(
  run: GithubWorkflowRunRecord
): string {
  const haystack = `${run.name ?? ""} ${run.display_title ?? ""} ${run.head_branch ?? ""}`.toLowerCase();
  if (haystack.includes("codex-astra")) return "codex-astra";
  if (haystack.includes("codex")) return "codex";
  if (haystack.includes("claude")) return "claude";
  if (haystack.includes("gemini")) return "gemini";
  return "github-actions";
}

export function inferWorkflowMode(run: GithubWorkflowRunRecord): string {
  const haystack = `${run.name ?? ""} ${run.display_title ?? ""} ${run.head_branch ?? ""}`.toLowerCase();
  if (
    haystack.includes("implement") ||
    haystack.includes("write") ||
    haystack.startsWith("codex/issue-") ||
    haystack.includes("/issue-")
  ) {
    return "write";
  }
  return "read-only";
}

export function inferRoundFromBranchOrTitle(
  headBranch?: string | null,
  displayTitle?: string | null
): number {
  const text = `${headBranch ?? ""} ${displayTitle ?? ""}`;
  const match = text.match(/(?:-r|round[\s:-]*)(\d+)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 1;
}

export function extractReferencedIssueNumbers(
  run: GithubWorkflowRunRecord
): number[] {
  const numbers = new Set<number>();

  for (const pr of run.pull_requests ?? []) {
    if (typeof pr.number === "number" && pr.number > 0) {
      numbers.add(pr.number);
    }
  }

  const branchMatch = run.head_branch?.match(/issue-(\d+)/i);
  if (branchMatch) {
    const num = Number(branchMatch[1]);
    if (Number.isFinite(num) && num > 0) numbers.add(num);
  }

  const titleMatch = run.display_title?.match(/#(\d+)/);
  if (titleMatch) {
    const num = Number(titleMatch[1]);
    if (Number.isFinite(num) && num > 0) numbers.add(num);
  }

  return Array.from(numbers);
}

export async function upsertGithubInstallationRecord(
  record: GithubInstallationRecord,
  userId?: string | null
) {
  const db = getDb();
  const installationBigInt = BigInt(record.id);
  const accountLogin = record.account?.login ?? `installation-${record.id}`;
  const accountType = record.account?.type ?? "User";
  const accountAvatarUrl = record.account?.avatar_url ?? null;
  const suspendedAt = record.suspended_at ? new Date(record.suspended_at) : null;

  return db.githubInstallation.upsert({
    where: { installationId: installationBigInt },
    create: {
      installationId: installationBigInt,
      accountLogin,
      accountType,
      accountAvatarUrl,
      suspendedAt,
      userId: userId ?? null,
    },
    update: {
      accountLogin,
      accountType,
      accountAvatarUrl,
      suspendedAt,
      ...(userId ? { userId } : {}),
    },
  });
}

export async function upsertManagedRepoRecord(
  installationDbId: string,
  repo: GithubRepositoryRecord,
  isActive = true
) {
  const db = getDb();
  const [fallbackOwner, fallbackName] = repo.full_name.split("/");
  const owner = repo.owner?.login || fallbackOwner || "";
  const name = repo.name || fallbackName || "";

  return db.managedRepo.upsert({
    where: { githubRepoId: BigInt(repo.id) },
    create: {
      githubRepoId: BigInt(repo.id),
      owner,
      name,
      fullName: repo.full_name,
      defaultBranch: repo.default_branch ?? "main",
      isPrivate: Boolean(repo.private),
      isActive,
      installationId: installationDbId,
    },
    update: {
      owner,
      name,
      fullName: repo.full_name,
      defaultBranch: repo.default_branch ?? "main",
      isPrivate: Boolean(repo.private),
      isActive,
      installationId: installationDbId,
    },
  });
}

export async function upsertWorkItemFromIssueOrPr(
  repoId: string,
  item: GithubIssueOrPrRecord,
  prMeta?: GithubPullRequestRecord
) {
  const db = getDb();
  const kind: WorkItemKind =
    item.pull_request || prMeta ? WorkItemKind.PR : WorkItemKind.ISSUE;
  const merged = Boolean(
    prMeta?.merged || prMeta?.merged_at || item.pull_request?.merged_at
  );

  const mapped = mapWorkItemToBoard({
    kind,
    state: item.state,
    merged,
    labels: item.labels ?? [],
  });

  const needsHumanReason =
    mapped.column === "NEEDS_HUMAN"
      ? mapped.normalizedLabels.some(
          (l) => l.toLowerCase() === "agent:round-limit"
        )
        ? "Reached max automated agent rounds"
        : "Escalated via status:needs-human"
      : null;

  const syncedAt = new Date();

  return db.workItem.upsert({
    where: {
      repoId_kind_githubNumber: {
        repoId,
        kind,
        githubNumber: item.number,
      },
    },
    create: {
      repoId,
      kind,
      githubNumber: item.number,
      githubNodeId: item.node_id ?? null,
      title: item.title,
      body: item.body ?? null,
      state: item.state,
      column: mapped.column,
      priority: mapped.priorityRank,
      authorLogin: item.user?.login ?? null,
      assigneeAgent: mapped.assignedAgent,
      labels: mapped.normalizedLabels,
      htmlUrl: item.html_url,
      headBranch: prMeta?.head?.ref ?? null,
      baseBranch: prMeta?.base?.ref ?? null,
      currentRound: mapped.reworkRound,
      needsHumanReason,
      lastSyncedAt: syncedAt,
    },
    update: {
      githubNodeId: item.node_id ?? undefined,
      title: item.title,
      body: item.body ?? null,
      state: item.state,
      column: mapped.column,
      priority: mapped.priorityRank,
      authorLogin: item.user?.login ?? null,
      assigneeAgent: mapped.assignedAgent,
      labels: mapped.normalizedLabels,
      htmlUrl: item.html_url,
      ...(prMeta?.head?.ref ? { headBranch: prMeta.head.ref } : {}),
      ...(prMeta?.base?.ref ? { baseBranch: prMeta.base.ref } : {}),
      currentRound: mapped.reworkRound,
      needsHumanReason,
      lastSyncedAt: syncedAt,
    },
  });
}

export async function upsertWorkItemFromPullRequest(
  repoId: string,
  pr: GithubPullRequestRecord
) {
  return upsertWorkItemFromIssueOrPr(
    repoId,
    {
      id: pr.id,
      node_id: pr.node_id,
      number: pr.number,
      title: pr.title,
      body: pr.body,
      state: pr.state,
      html_url: pr.html_url,
      user: pr.user,
      labels: pr.labels,
      pull_request: {
        html_url: pr.html_url,
        merged_at: pr.merged_at ?? null,
      },
      updated_at: pr.updated_at,
    },
    pr
  );
}

export async function upsertAgentRunFromWorkflowRun(
  repoId: string,
  run: GithubWorkflowRunRecord
): Promise<boolean> {
  const db = getDb();
  const refNumbers = extractReferencedIssueNumbers(run);
  if (refNumbers.length === 0) return false;

  const workItem = await db.workItem.findFirst({
    where: {
      repoId,
      githubNumber: { in: refNumbers },
    },
    orderBy: { updatedAt: "desc" },
  });

  if (!workItem) return false;

  const githubRunId = BigInt(run.id);
  const status = mapWorkflowRunStatus(run.status, run.conclusion);
  const agentProvider = inferAgentProviderFromWorkflow(run);
  const mode = inferWorkflowMode(run);
  const round = inferRoundFromBranchOrTitle(run.head_branch, run.display_title);
  const startedAt = run.run_started_at
    ? new Date(run.run_started_at)
    : run.created_at
      ? new Date(run.created_at)
      : null;
  const finishedAt =
    run.status?.toLowerCase() === "completed" && run.updated_at
      ? new Date(run.updated_at)
      : null;
  const summary =
    [run.name, run.display_title, run.conclusion ? `(${run.conclusion})` : null]
      .filter(Boolean)
      .join(" · ") || null;

  const existing = await db.agentRun.findFirst({
    where: {
      workItemId: workItem.id,
      githubRunId,
    },
  });

  if (existing) {
    await db.agentRun.update({
      where: { id: existing.id },
      data: {
        agentProvider,
        round,
        mode,
        status,
        githubRunUrl: run.html_url,
        summary,
        startedAt,
        finishedAt,
      },
    });
  } else {
    await db.agentRun.create({
      data: {
        workItemId: workItem.id,
        agentProvider,
        round,
        mode,
        status,
        githubRunId,
        githubRunUrl: run.html_url,
        summary,
        startedAt,
        finishedAt,
      },
    });
  }

  return true;
}

export async function syncManagedRepo(repoId: string): Promise<RepoSyncSummary> {
  const db = getDb();
  const repo = await db.managedRepo.findUnique({
    where: { id: repoId },
    include: { installation: true },
  });

  if (!repo) {
    throw new Error(`ManagedRepo not found: ${repoId}`);
  }

  const installationId = repo.installation.installationId;

  const [issuesAndPrs, pullRequests, workflowRuns] = await Promise.all([
    listRepoIssuesAndPrs(installationId, repo.owner, repo.name, 50),
    listRepoPullRequests(installationId, repo.owner, repo.name, 30).catch(
      () => [] as GithubPullRequestRecord[]
    ),
    listRepoWorkflowRuns(installationId, repo.owner, repo.name, 30).catch(
      () => [] as GithubWorkflowRunRecord[]
    ),
  ]);

  const prByNumber = new Map<number, GithubPullRequestRecord>();
  for (const pr of pullRequests) {
    prByNumber.set(pr.number, pr);
  }

  let workItemsSynced = 0;
  for (const item of issuesAndPrs) {
    const prMeta = item.pull_request ? prByNumber.get(item.number) : undefined;
    await upsertWorkItemFromIssueOrPr(repo.id, item, prMeta);
    workItemsSynced += 1;
  }

  // Also ensure any PR not present in the recent issues page gets synced
  const seenPrNumbers = new Set(
    issuesAndPrs.filter((i) => Boolean(i.pull_request)).map((i) => i.number)
  );
  for (const pr of pullRequests) {
    if (!seenPrNumbers.has(pr.number)) {
      await upsertWorkItemFromPullRequest(repo.id, pr);
      workItemsSynced += 1;
    }
  }

  let agentRunsSynced = 0;
  for (const run of workflowRuns) {
    const synced = await upsertAgentRunFromWorkflowRun(repo.id, run);
    if (synced) agentRunsSynced += 1;
  }

  return {
    repoId: repo.id,
    fullName: repo.fullName,
    workItemsSynced,
    agentRunsSynced,
    syncedAt: new Date().toISOString(),
  };
}

export async function verifyUserAccessToInstallation(
  installationId: bigint | number | string,
  user: { id: string; githubId: string | null; login: string },
  installationRecord?: GithubInstallationRecord
): Promise<{ allowed: boolean; installation: GithubInstallationRecord | null }> {
  const db = getDb();
  const numericId = BigInt(installationId);

  let record = installationRecord ?? null;
  if (!record) {
    try {
      record = await getAppInstallation(numericId);
    } catch {
      return { allowed: false, installation: null };
    }
  }

  // 1. Personal account installation matching authenticated user
  if (
    record.account &&
    ((user.githubId && String(record.account.id) === user.githubId) ||
      record.account.login.toLowerCase() === user.login.toLowerCase())
  ) {
    return { allowed: true, installation: record };
  }

  // 2. Existing installation already linked to this user in DB
  const existing = await db.githubInstallation.findUnique({
    where: { installationId: numericId },
  });
  if (existing && existing.userId === user.id) {
    return { allowed: true, installation: record };
  }

  // 3. Organization installation: check if user has admin/maintain/write permission on an installed repo
  try {
    const repos = await listInstallationRepos(numericId);
    for (const repo of repos.slice(0, 3)) {
      const perm = await getRepoCollaboratorPermission(
        numericId,
        repo.owner.login,
        repo.name,
        user.login
      );
      if (perm === "admin" || perm === "maintain" || perm === "write") {
        return { allowed: true, installation: record };
      }
    }
  } catch {
    return { allowed: false, installation: record };
  }

  return { allowed: false, installation: record };
}

export interface SyncInstallationReposResult {
  activeRepoIds: string[];
  activeGithubRepoIds: bigint[];
  deactivatedCount: number;
}

export async function deactivateRemovedReposForInstallation(
  installationDbId: string,
  removedGithubRepoIds: ReadonlyArray<bigint | number>
): Promise<number> {
  if (removedGithubRepoIds.length === 0) return 0;
  const db = getDb();
  const ids = removedGithubRepoIds.map((id) => BigInt(id));
  const result = await db.managedRepo.updateMany({
    where: {
      installationId: installationDbId,
      githubRepoId: { in: ids },
      isActive: true,
    },
    data: { isActive: false },
  });
  return result.count;
}

export async function syncInstallationRepos(
  installationDbId: string,
  installationGithubId: bigint | number | string,
  remoteReposOverride?: GithubRepositoryRecord[]
): Promise<SyncInstallationReposResult> {
  const db = getDb();
  const remoteRepos =
    remoteReposOverride ?? (await listInstallationRepos(installationGithubId));

  const activeGithubRepoIds: bigint[] = [];
  const activeRepoIds: string[] = [];

  for (const repo of remoteRepos) {
    const saved = await upsertManagedRepoRecord(installationDbId, repo, true);
    activeGithubRepoIds.push(saved.githubRepoId);
    activeRepoIds.push(saved.id);
  }

  // Deactivate any repos previously attached to this installation that are no longer authorized
  const deactivated = await db.managedRepo.updateMany({
    where: {
      installationId: installationDbId,
      isActive: true,
      ...(activeGithubRepoIds.length > 0
        ? { githubRepoId: { notIn: activeGithubRepoIds } }
        : {}),
    },
    data: { isActive: false },
  });

  return {
    activeRepoIds,
    activeGithubRepoIds,
    deactivatedCount: deactivated.count,
  };
}

export async function syncInstallationAndRepos(
  installationRecord: GithubInstallationRecord,
  userId: string,
  options: { syncWorkItems?: boolean } = { syncWorkItems: true }
): Promise<InstallationSyncSummary> {
  const installation = await upsertGithubInstallationRecord(
    installationRecord,
    userId
  );

  const { activeRepoIds } = await syncInstallationRepos(
    installation.id,
    installation.installationId
  );

  const repoSummaries: RepoSyncSummary[] = [];
  if (options.syncWorkItems !== false) {
    for (const repoId of activeRepoIds) {
      try {
        const summary = await syncManagedRepo(repoId);
        repoSummaries.push(summary);
      } catch {
        // Isolate per-repo sync errors so onboarding still completes for remaining repos
      }
    }
  }

  return {
    installationDbId: installation.id,
    installationId: installation.installationId.toString(),
    reposCount: activeRepoIds.length,
    repoSummaries,
  };
}

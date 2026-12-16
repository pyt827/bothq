import { getDb } from "@/lib/db";
import { pickFleetVariables } from "@/lib/fleet";
import {
  getInstallationAccessToken,
  getRepoActionsWorkflowPermissions,
  getRepoFileContent,
  listRepoLabels,
  listRepoVariables,
} from "@/lib/github-app";
import {
  evaluateRepoHealth,
  type RepoHealthReport,
} from "@/lib/repo-health";

interface CachedHealthEntry {
  report: RepoHealthReport;
  cachedAtMs: number;
}

const HEALTH_CACHE_TTL_MS = 60_000;

const globalForRepoHealth = globalThis as unknown as {
  bothqRepoHealthCache?: Map<string, CachedHealthEntry>;
};

function getHealthCache(): Map<string, CachedHealthEntry> {
  if (!globalForRepoHealth.bothqRepoHealthCache) {
    globalForRepoHealth.bothqRepoHealthCache = new Map();
  }
  return globalForRepoHealth.bothqRepoHealthCache;
}

export function invalidateRepoHealthCache(repoId: string): void {
  getHealthCache().delete(repoId);
}

export interface OwnedRepoWithInstallation {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  installation: {
    installationId: bigint;
  };
}

export async function runRepoHealthCheck(
  repo: OwnedRepoWithInstallation,
  options: { bypassCache?: boolean } = {}
): Promise<RepoHealthReport> {
  const cache = getHealthCache();
  if (!options.bypassCache) {
    const existing = cache.get(repo.id);
    if (existing && Date.now() - existing.cachedAtMs < HEALTH_CACHE_TTL_MS) {
      return existing.report;
    }
  }

  const token = await getInstallationAccessToken(
    repo.installation.installationId
  );

  const [
    labelsRes,
    dispatchWorkflowFile,
    agentsMdFile,
    codexRulesFile,
    watchlistFile,
    workflowPermissions,
    repoVars,
  ] = await Promise.all([
    listRepoLabels(token, repo.owner, repo.name).catch(() => []),
    getRepoFileContent(
      token,
      repo.owner,
      repo.name,
      ".github/workflows/codex-dispatch.yml",
      repo.defaultBranch
    ).catch(() => null),
    getRepoFileContent(
      token,
      repo.owner,
      repo.name,
      "AGENTS.md",
      repo.defaultBranch
    ).catch(() => null),
    getRepoFileContent(
      token,
      repo.owner,
      repo.name,
      ".github/agent-rules/codex-rules.md",
      repo.defaultBranch
    ).catch(() => null),
    getRepoFileContent(
      token,
      repo.owner,
      repo.name,
      ".github/agent-rules/intel-watchlist.md",
      repo.defaultBranch
    ).catch(() => null),
    getRepoActionsWorkflowPermissions(token, repo.owner, repo.name),
    listRepoVariables(token, repo.owner, repo.name).catch(() => []),
  ]);

  const fleetVars = pickFleetVariables(repoVars);
  const report = evaluateRepoHealth({
    fullName: repo.fullName,
    existingLabelNames: labelsRes.map((l) => l.name),
    hasDispatchWorkflow: Boolean(dispatchWorkflowFile),
    hasAgentsMd: Boolean(agentsMdFile),
    hasCodexRules: Boolean(codexRulesFile),
    hasWatchlistFile: Boolean(watchlistFile),
    canActionsCreatePr:
      typeof workflowPermissions?.can_approve_pull_request_reviews === "boolean"
        ? workflowPermissions.can_approve_pull_request_reviews
        : null,
    codexModelVar: fleetVars.CODEX_MODEL ?? null,
    codexAstraModelVar: fleetVars.CODEX_ASTRA_MODEL ?? null,
  });

  cache.set(repo.id, { report, cachedAtMs: Date.now() });

  // Soft-touch ManagedRepo.updatedAt without altering schema
  try {
    const db = getDb();
    await db.managedRepo.update({
      where: { id: repo.id },
      data: { updatedAt: new Date() },
    });
  } catch {
    // Non-fatal
  }

  return report;
}

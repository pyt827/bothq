import crypto from "node:crypto";
import {
  getGithubAppConfig,
  type GithubAppConfig,
} from "@/lib/github-config";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const USER_AGENT = "BotHQ";

interface CachedInstallationToken {
  token: string;
  expiresAtMs: number;
}

const globalForGithubTokens = globalThis as unknown as {
  bothqInstallationTokens?: Map<string, CachedInstallationToken>;
};

function getTokenCache(): Map<string, CachedInstallationToken> {
  if (!globalForGithubTokens.bothqInstallationTokens) {
    globalForGithubTokens.bothqInstallationTokens = new Map();
  }
  return globalForGithubTokens.bothqInstallationTokens;
}

export class GithubApiError extends Error {
  readonly status: number;
  readonly detail?: string;

  constructor(message: string, status: number, detail?: string) {
    super(message);
    this.name = "GithubApiError";
    this.status = status;
    this.detail = detail;
  }
}

export interface GithubAccount {
  id: number;
  login: string;
  type: string;
  avatar_url?: string | null;
}

export interface GithubAuthenticatedUser {
  id: number;
  login: string;
  name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

export interface GithubInstallationRecord {
  id: number;
  account: GithubAccount | null;
  suspended_at?: string | null;
}

export interface GithubRepositoryRecord {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch?: string | null;
  owner: {
    login: string;
  };
}

export interface GithubLabelRecord {
  name?: string;
}

export interface GithubIssueOrPrRecord {
  id: number;
  node_id?: string;
  number: number;
  title: string;
  body?: string | null;
  state: string;
  html_url: string;
  user?: {
    login?: string;
    avatar_url?: string | null;
    type?: string;
  } | null;
  labels: Array<string | GithubLabelRecord>;
  pull_request?: {
    url?: string;
    html_url?: string;
    merged_at?: string | null;
  };
  updated_at?: string;
  created_at?: string;
}

export interface GithubPullRequestRecord {
  id: number;
  node_id?: string;
  number: number;
  title: string;
  body?: string | null;
  state: string;
  merged?: boolean;
  merged_at?: string | null;
  mergeable?: boolean | null;
  mergeable_state?: string | null;
  draft?: boolean;
  html_url: string;
  user?: {
    login?: string;
    avatar_url?: string | null;
    type?: string;
  } | null;
  labels: Array<string | GithubLabelRecord>;
  head?: {
    ref?: string;
    sha?: string;
  };
  base?: {
    ref?: string;
  };
  updated_at?: string;
}

export interface GithubCommentRecord {
  id: number;
  body: string;
  html_url: string;
  created_at: string;
  updated_at: string;
  user?: {
    login?: string;
    avatar_url?: string | null;
    type?: string;
  } | null;
}

export interface GithubThreadRecord {
  issue: GithubIssueOrPrRecord;
  comments: GithubCommentRecord[];
  pullRequest: GithubPullRequestRecord | null;
}

export interface GithubMergeResult {
  sha: string;
  merged: boolean;
  message: string;
}

export interface GithubActionVariable {
  name: string;
  value: string;
  created_at?: string;
  updated_at?: string;
}

export interface GithubFullLabelRecord {
  name: string;
  color: string;
  description?: string | null;
}

export interface GithubFileContentRecord {
  path: string;
  sha: string;
  content: string;
  htmlUrl: string | null;
}

export interface GithubActionsWorkflowPermissions {
  default_workflow_permissions?: string;
  can_approve_pull_request_reviews?: boolean;
}

export interface GithubCreatedPullRequest {
  number: number;
  html_url: string;
  title: string;
}

export interface GithubWorkflowRunRecord {
  id: number;
  name?: string | null;
  display_title?: string | null;
  status?: string | null;
  conclusion?: string | null;
  html_url: string;
  head_branch?: string | null;
  run_started_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  pull_requests?: Array<{
    number: number;
  }>;
}

function requireConfig(override?: GithubAppConfig): GithubAppConfig {
  const cfg = override ?? getGithubAppConfig();
  if (!cfg) {
    throw new Error("GitHub App is not configured.");
  }
  return cfg;
}

export function createGithubAppJwt(
  config?: GithubAppConfig,
  nowSec: number = Math.floor(Date.now() / 1000)
): string {
  const cfg = requireConfig(config);
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" }),
    "utf8"
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      iat: nowSec - 60,
      exp: nowSec + 9 * 60,
      iss: cfg.appId,
    }),
    "utf8"
  ).toString("base64url");

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(cfg.privateKeyPem, "base64url");
  return `${signingInput}.${signature}`;
}

async function extractGithubErrorDetail(
  response: Response
): Promise<string | undefined> {
  try {
    const text = await response.text();
    if (!text) return undefined;
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === "string" && parsed.message.trim()) {
      return parsed.message.trim().slice(0, 200);
    }
  } catch {
    // Ignore non-JSON error responses
  }
  return undefined;
}

async function githubFetchRaw(
  path: string,
  options: {
    method?: string;
    token: string;
    body?: unknown;
  }
): Promise<Response> {
  const url = path.startsWith("http") ? path : `${GITHUB_API_BASE}${path}`;
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${options.token}`,
      "User-Agent": USER_AGENT,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      ...(options.body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body:
      options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await extractGithubErrorDetail(response);
    throw new GithubApiError(
      detail
        ? `GitHub API (${response.status}): ${detail}`
        : `GitHub API request failed (${response.status}) for ${path}`,
      response.status,
      detail
    );
  }

  return response;
}

async function githubFetchJson<T>(
  path: string,
  options: {
    method?: string;
    token: string;
    body?: unknown;
  }
): Promise<T> {
  const response = await githubFetchRaw(path, options);
  if (response.status === 204) {
    return undefined as T;
  }
  const text = await response.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

export async function getInstallationAccessToken(
  installationId: bigint | number | string,
  config?: GithubAppConfig
): Promise<string> {
  const key = String(installationId);
  const cache = getTokenCache();
  const existing = cache.get(key);
  if (existing && existing.expiresAtMs - Date.now() > 60_000) {
    return existing.token;
  }

  const jwt = createGithubAppJwt(config);
  const data = await githubFetchJson<{ token: string; expires_at: string }>(
    `/app/installations/${encodeURIComponent(key)}/access_tokens`,
    {
      method: "POST",
      token: jwt,
    }
  );

  const expiresAtMs = Date.parse(data.expires_at) || Date.now() + 50 * 60_000;
  cache.set(key, {
    token: data.token,
    expiresAtMs,
  });

  return data.token;
}

export async function exchangeOAuthCodeForToken(
  code: string,
  redirectUri?: string,
  config?: GithubAppConfig
): Promise<string> {
  const cfg = requireConfig(config);
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
  });
  if (redirectUri) {
    body.set("redirect_uri", redirectUri);
  }

  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    },
    body: body.toString(),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new GithubApiError(
      `GitHub OAuth token exchange failed (${response.status})`,
      response.status
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!data.access_token) {
    throw new GithubApiError(
      data.error_description || data.error || "Missing OAuth access_token",
      400
    );
  }

  return data.access_token;
}

export async function getAuthenticatedUser(
  userAccessToken: string
): Promise<GithubAuthenticatedUser> {
  return githubFetchJson<GithubAuthenticatedUser>("/user", {
    token: userAccessToken,
  });
}

export async function listUserInstallations(
  userAccessToken: string
): Promise<GithubInstallationRecord[]> {
  const data = await githubFetchJson<{
    installations?: GithubInstallationRecord[];
  }>("/user/installations?per_page=100", {
    token: userAccessToken,
  });
  return data.installations ?? [];
}

export async function getAppInstallation(
  installationId: bigint | number | string,
  config?: GithubAppConfig
): Promise<GithubInstallationRecord> {
  const jwt = createGithubAppJwt(config);
  return githubFetchJson<GithubInstallationRecord>(
    `/app/installations/${encodeURIComponent(String(installationId))}`,
    {
      token: jwt,
    }
  );
}

export async function listInstallationRepos(
  installationId: bigint | number | string,
  config?: GithubAppConfig
): Promise<GithubRepositoryRecord[]> {
  const token = await getInstallationAccessToken(installationId, config);
  const allRepos: GithubRepositoryRecord[] = [];
  const maxPages = 5;

  for (let page = 1; page <= maxPages; page += 1) {
    const data = await githubFetchJson<{
      repositories?: GithubRepositoryRecord[];
    }>(`/installation/repositories?per_page=100&page=${page}`, {
      token,
    });
    const batch = data.repositories ?? [];
    allRepos.push(...batch);
    if (batch.length < 100) break;
  }

  return allRepos;
}

export async function getRepoCollaboratorPermission(
  installationId: bigint | number | string,
  owner: string,
  repo: string,
  username: string,
  config?: GithubAppConfig
): Promise<string | null> {
  try {
    const token = await getInstallationAccessToken(installationId, config);
    const data = await githubFetchJson<{ permission?: string }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/collaborators/${encodeURIComponent(username)}/permission`,
      { token }
    );
    return data.permission ?? null;
  } catch {
    return null;
  }
}

export async function listRepoIssuesAndPrs(
  installationId: bigint | number | string,
  owner: string,
  repo: string,
  perPage = 50,
  config?: GithubAppConfig
): Promise<GithubIssueOrPrRecord[]> {
  const token = await getInstallationAccessToken(installationId, config);
  return githubFetchJson<GithubIssueOrPrRecord[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=all&sort=updated&direction=desc&per_page=${perPage}`,
    { token }
  );
}

export async function listRepoPullRequests(
  installationId: bigint | number | string,
  owner: string,
  repo: string,
  perPage = 30,
  config?: GithubAppConfig
): Promise<GithubPullRequestRecord[]> {
  const token = await getInstallationAccessToken(installationId, config);
  return githubFetchJson<GithubPullRequestRecord[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=${perPage}`,
    { token }
  );
}

export async function listRepoWorkflowRuns(
  installationId: bigint | number | string,
  owner: string,
  repo: string,
  perPage = 30,
  config?: GithubAppConfig
): Promise<GithubWorkflowRunRecord[]> {
  const token = await getInstallationAccessToken(installationId, config);
  const data = await githubFetchJson<{
    workflow_runs?: GithubWorkflowRunRecord[];
  }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=${perPage}`,
    { token }
  );
  return data.workflow_runs ?? [];
}

export async function getIssueOrPrThread(
  token: string,
  owner: string,
  repo: string,
  number: number
): Promise<GithubThreadRecord> {
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const [issue, comments] = await Promise.all([
    githubFetchJson<GithubIssueOrPrRecord>(`${repoPath}/issues/${number}`, {
      token,
    }),
    githubFetchJson<GithubCommentRecord[]>(
      `${repoPath}/issues/${number}/comments?per_page=100`,
      { token }
    ),
  ]);

  let pullRequest: GithubPullRequestRecord | null = null;
  if (issue.pull_request) {
    pullRequest = await githubFetchJson<GithubPullRequestRecord>(
      `${repoPath}/pulls/${number}`,
      { token }
    ).catch(() => null);
  }

  return {
    issue,
    comments,
    pullRequest,
  };
}

export async function createIssue(
  token: string,
  owner: string,
  repo: string,
  input: {
    title: string;
    body: string;
    labels?: string[];
  }
): Promise<GithubIssueOrPrRecord> {
  return githubFetchJson<GithubIssueOrPrRecord>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`,
    {
      method: "POST",
      token,
      body: {
        title: input.title,
        body: input.body,
        ...(input.labels && input.labels.length > 0
          ? { labels: input.labels }
          : {}),
      },
    }
  );
}

export async function createIssueComment(
  token: string,
  owner: string,
  repo: string,
  number: number,
  body: string
): Promise<GithubCommentRecord> {
  return githubFetchJson<GithubCommentRecord>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}/comments`,
    {
      method: "POST",
      token,
      body: { body },
    }
  );
}

export async function addIssueLabels(
  token: string,
  owner: string,
  repo: string,
  number: number,
  labels: string[]
): Promise<GithubLabelRecord[]> {
  if (labels.length === 0) return [];
  return githubFetchJson<GithubLabelRecord[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}/labels`,
    {
      method: "POST",
      token,
      body: { labels },
    }
  );
}

export async function removeIssueLabel(
  token: string,
  owner: string,
  repo: string,
  number: number,
  labelName: string
): Promise<void> {
  try {
    await githubFetchRaw(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}/labels/${encodeURIComponent(labelName)}`,
      {
        method: "DELETE",
        token,
      }
    );
  } catch (error) {
    if (error instanceof GithubApiError && error.status === 404) {
      return;
    }
    throw error;
  }
}

export async function updateIssueState(
  token: string,
  owner: string,
  repo: string,
  number: number,
  state: "open" | "closed"
): Promise<GithubIssueOrPrRecord> {
  return githubFetchJson<GithubIssueOrPrRecord>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}`,
    {
      method: "PATCH",
      token,
      body: { state },
    }
  );
}

export async function mergePullRequest(
  token: string,
  owner: string,
  repo: string,
  number: number,
  options?: {
    commitTitle?: string;
    commitMessage?: string;
  }
): Promise<GithubMergeResult> {
  return githubFetchJson<GithubMergeResult>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}/merge`,
    {
      method: "PUT",
      token,
      body: {
        merge_method: "squash",
        ...(options?.commitTitle ? { commit_title: options.commitTitle } : {}),
        ...(options?.commitMessage
          ? { commit_message: options.commitMessage }
          : {}),
      },
    }
  );
}

export async function listRepoVariables(
  token: string,
  owner: string,
  repo: string
): Promise<GithubActionVariable[]> {
  const data = await githubFetchJson<{ variables?: GithubActionVariable[] }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/variables?per_page=100`,
    { token }
  );
  return data.variables ?? [];
}

export async function upsertRepoVariable(
  token: string,
  owner: string,
  repo: string,
  name: string,
  value: string
): Promise<void> {
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  try {
    await githubFetchRaw(
      `${repoPath}/actions/variables/${encodeURIComponent(name)}`,
      {
        method: "PATCH",
        token,
        body: { name, value },
      }
    );
  } catch (error) {
    if (error instanceof GithubApiError && error.status === 404) {
      await githubFetchRaw(`${repoPath}/actions/variables`, {
        method: "POST",
        token,
        body: { name, value },
      });
      return;
    }
    throw error;
  }
}

function encodeRepoPathSegments(filePath: string): string {
  return filePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function listRepoLabels(
  token: string,
  owner: string,
  repo: string
): Promise<GithubFullLabelRecord[]> {
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const all: GithubFullLabelRecord[] = [];
  for (let page = 1; page <= 3; page += 1) {
    const batch = await githubFetchJson<GithubFullLabelRecord[]>(
      `${repoPath}/labels?per_page=100&page=${page}`,
      { token }
    );
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

export async function createRepoLabel(
  token: string,
  owner: string,
  repo: string,
  label: {
    name: string;
    color: string;
    description?: string;
  }
): Promise<boolean> {
  try {
    await githubFetchJson<GithubFullLabelRecord>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/labels`,
      {
        method: "POST",
        token,
        body: {
          name: label.name,
          color: label.color.replace(/^#/, ""),
          description: label.description ?? "",
        },
      }
    );
    return true;
  } catch (error) {
    // 422 means the label already exists — treat as idempotent no-op
    if (error instanceof GithubApiError && error.status === 422) {
      return false;
    }
    throw error;
  }
}

export async function getRepoFileContent(
  token: string,
  owner: string,
  repo: string,
  filePath: string,
  ref?: string
): Promise<GithubFileContentRecord | null> {
  const encodedPath = encodeRepoPathSegments(filePath);
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : "";
  try {
    const data = await githubFetchJson<{
      type?: string;
      path?: string;
      sha?: string;
      content?: string;
      encoding?: string;
      html_url?: string | null;
    }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}${query}`,
      { token }
    );

    if (data.type && data.type !== "file") return null;
    const rawContent =
      data.encoding === "base64" && typeof data.content === "string"
        ? Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8")
        : (data.content ?? "");

    return {
      path: data.path ?? filePath,
      sha: data.sha ?? "",
      content: rawContent,
      htmlUrl: data.html_url ?? null,
    };
  } catch (error) {
    if (error instanceof GithubApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function getRepoActionsWorkflowPermissions(
  token: string,
  owner: string,
  repo: string
): Promise<GithubActionsWorkflowPermissions | null> {
  try {
    return await githubFetchJson<GithubActionsWorkflowPermissions>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/permissions/workflow`,
      { token }
    );
  } catch (error) {
    if (
      error instanceof GithubApiError &&
      (error.status === 403 || error.status === 404)
    ) {
      return null;
    }
    return null;
  }
}

const NOISY_TREE_PREFIXES = [
  "node_modules/",
  ".next/",
  ".git/",
  "dist/",
  "build/",
  "out/",
  "coverage/",
  ".vercel/",
  ".turbo/",
  "vendor/",
];

const NOISY_TREE_FILENAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "cargo.lock",
  "poetry.lock",
  ".ds_store",
]);

const NOISY_TREE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".ico",
  ".webp",
  ".bmp",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".pdf",
  ".zip",
  ".tar",
  ".gz",
  ".map",
  ".mp4",
  ".mp3",
  ".mov",
]);

export function filterRepoFileTreePaths(
  paths: ReadonlyArray<string>,
  limit = 500
): string[] {
  const filtered: string[] = [];
  for (const rawPath of paths) {
    const normalized = rawPath.trim().replace(/^\/+/, "");
    if (!normalized) continue;
    const lower = normalized.toLowerCase();

    if (
      NOISY_TREE_PREFIXES.some(
        (prefix) => lower.startsWith(prefix) || lower.includes(`/${prefix}`)
      )
    ) {
      continue;
    }

    const baseName = lower.split("/").pop() ?? "";
    if (NOISY_TREE_FILENAMES.has(baseName)) continue;

    const dotIdx = baseName.lastIndexOf(".");
    if (dotIdx > 0) {
      const ext = baseName.slice(dotIdx);
      if (NOISY_TREE_EXTENSIONS.has(ext)) continue;
    }

    filtered.push(normalized);
  }

  filtered.sort((a, b) => a.localeCompare(b));
  return filtered.slice(0, limit);
}

export async function getRepoFileTree(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  limit = 500
): Promise<{ files: string[]; truncated: boolean }> {
  const data = await githubFetchJson<{
    tree?: Array<{ path?: string; type?: string }>;
    truncated?: boolean;
  }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { token }
  );

  const blobPaths = (data.tree ?? [])
    .filter((entry) => entry.type === "blob" && typeof entry.path === "string")
    .map((entry) => entry.path as string);

  const files = filterRepoFileTreePaths(blobPaths, limit);
  return {
    files,
    truncated: Boolean(data.truncated) || blobPaths.length > files.length,
  };
}

export async function getBranchHeadSha(
  token: string,
  owner: string,
  repo: string,
  branch: string
): Promise<string> {
  const data = await githubFetchJson<{ object?: { sha?: string } }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(branch)}`,
    { token }
  );
  if (!data.object?.sha) {
    throw new GithubApiError(`Unable to resolve head SHA for branch ${branch}`, 404);
  }
  return data.object.sha;
}

export async function createBranchRef(
  token: string,
  owner: string,
  repo: string,
  newBranch: string,
  baseSha: string
): Promise<void> {
  await githubFetchJson<unknown>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs`,
    {
      method: "POST",
      token,
      body: {
        ref: `refs/heads/${newBranch}`,
        sha: baseSha,
      },
    }
  );
}

export async function createOrUpdateRepoFile(
  token: string,
  owner: string,
  repo: string,
  input: {
    path: string;
    content: string;
    message: string;
    branch: string;
    sha?: string | null;
  }
): Promise<void> {
  const encodedPath = encodeRepoPathSegments(input.path);
  await githubFetchJson<unknown>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    {
      method: "PUT",
      token,
      body: {
        message: input.message,
        content: Buffer.from(input.content, "utf8").toString("base64"),
        branch: input.branch,
        ...(input.sha ? { sha: input.sha } : {}),
      },
    }
  );
}

export async function createPullRequest(
  token: string,
  owner: string,
  repo: string,
  input: {
    title: string;
    body: string;
    head: string;
    base: string;
  }
): Promise<GithubCreatedPullRequest> {
  return githubFetchJson<GithubCreatedPullRequest>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`,
    {
      method: "POST",
      token,
      body: {
        title: input.title,
        body: input.body,
        head: input.head,
        base: input.base,
      },
    }
  );
}

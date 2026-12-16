import { NextResponse } from "next/server";
import {
  findOwnedActiveRepo,
  NO_STORE_HEADERS,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import {
  createBranchRef,
  createOrUpdateRepoFile,
  createPullRequest,
  getBranchHeadSha,
  getInstallationAccessToken,
  getRepoFileContent,
  GithubApiError,
} from "@/lib/github-app";
import { validateGitopsConfigUpdate } from "@/lib/gitops-config";
import { invalidateRepoHealthCache } from "@/lib/repo-health-server";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const repo = await findOwnedActiveRepo(id, auth.user.id);
  if (!repo) {
    return NextResponse.json(
      { ok: false, error: "Repository not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let body: { path?: unknown; content?: unknown; commitMessage?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const validated = validateGitopsConfigUpdate(body);
  if (!validated.ok) {
    return NextResponse.json(
      { ok: false, error: validated.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { spec, content, commitMessage, prTitle, branchName } = validated.data;

  try {
    const token = await getInstallationAccessToken(
      repo.installation.installationId
    );
    const [baseSha, existingFile] = await Promise.all([
      getBranchHeadSha(token, repo.owner, repo.name, repo.defaultBranch),
      getRepoFileContent(
        token,
        repo.owner,
        repo.name,
        spec.path,
        repo.defaultBranch
      ),
    ]);

    // Strict GitOps: always commit to an isolated config branch and open a PR
    await createBranchRef(token, repo.owner, repo.name, branchName, baseSha);
    await createOrUpdateRepoFile(token, repo.owner, repo.name, {
      path: spec.path,
      content,
      message: commitMessage,
      branch: branchName,
      sha: existingFile?.sha ?? null,
    });

    const pr = await createPullRequest(token, repo.owner, repo.name, {
      title: prTitle,
      head: branchName,
      base: repo.defaultBranch,
      body: [
        `### BotHQ GitOps Config Update (\`${spec.path}\`)`,
        "",
        `- Target file: \`${spec.path}\``,
        `- Initiated by: \`@${auth.user.login}\` via BotHQ Control Plane`,
        "- Branch-isolated change (never pushed directly to default branch).",
      ].join("\n"),
    });

    invalidateRepoHealthCache(repo.id);

    return NextResponse.json(
      {
        ok: true,
        path: spec.path,
        branch: branchName,
        prNumber: pr.number,
        prUrl: pr.html_url,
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
            : "Failed to open GitOps config PR.",
      },
      {
        status: status >= 400 && status < 500 ? status : 502,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}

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
import {
  BOOTSTRAP_CORE_FILES,
  type BootstrapCoreFilePath,
  buildBootstrapTemplates,
} from "@/lib/repo-health";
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

  try {
    const token = await getInstallationAccessToken(
      repo.installation.installationId
    );

    const existingResults = await Promise.all(
      BOOTSTRAP_CORE_FILES.map(async (filePath) => ({
        filePath,
        exists: Boolean(
          await getRepoFileContent(
            token,
            repo.owner,
            repo.name,
            filePath,
            repo.defaultBranch
          )
        ),
      }))
    );

    const missingFiles: BootstrapCoreFilePath[] = existingResults
      .filter((r) => !r.exists)
      .map((r) => r.filePath);

    if (missingFiles.length === 0) {
      return NextResponse.json(
        {
          ok: true,
          alreadyBootstrapped: true,
          filesCreated: [],
          message:
            "All 3 core orchestration files already exist on the default branch.",
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const baseSha = await getBranchHeadSha(
      token,
      repo.owner,
      repo.name,
      repo.defaultBranch
    );
    const branchName = `bothq/bootstrap-orchestration-${Math.floor(Date.now() / 1000)}`;

    // GitOps invariant: always branch off defaultBranch and open a PR — never push directly to defaultBranch
    await createBranchRef(token, repo.owner, repo.name, branchName, baseSha);

    const templates = buildBootstrapTemplates(repo.fullName);
    for (const filePath of missingFiles) {
      await createOrUpdateRepoFile(token, repo.owner, repo.name, {
        path: filePath,
        content: templates[filePath],
        message: `chore(bothq): bootstrap ${filePath}`,
        branch: branchName,
      });
    }

    const pr = await createPullRequest(token, repo.owner, repo.name, {
      title: "chore(bothq): bootstrap multi-agent orchestration files",
      head: branchName,
      base: repo.defaultBranch,
      body: [
        "### BotHQ Orchestration Bootstrap",
        "",
        "This PR adds the missing BotHQ orchestration templates without touching your default branch directly:",
        ...missingFiles.map((f) => `- \`${f}\``),
        "",
        "#### Next Steps",
        "1. Review and customize verification commands in `AGENTS.md`.",
        "2. Ensure your BYOK API secret (e.g., `OPENAI_API_KEY`) is configured in **Settings → Secrets and variables → Actions**.",
        "3. Merge this PR to activate BotHQ agent orchestration.",
      ].join("\n"),
    });

    invalidateRepoHealthCache(repo.id);

    return NextResponse.json(
      {
        ok: true,
        alreadyBootstrapped: false,
        branch: branchName,
        filesCreated: missingFiles,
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
            : "Failed to create bootstrap Pull Request.",
      },
      {
        status: status >= 400 && status < 500 ? status : 502,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}

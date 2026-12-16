import { NextResponse } from "next/server";
import {
  findOwnedActiveRepo,
  NO_STORE_HEADERS,
  verifyReadApiAuth,
} from "@/lib/auth-guards";
import {
  getInstallationAccessToken,
  getRepoFileTree,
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
    const { files, truncated } = await getRepoFileTree(
      token,
      repo.owner,
      repo.name,
      repo.defaultBranch,
      500
    );

    return NextResponse.json(
      {
        ok: true,
        repoId: repo.id,
        fullName: repo.fullName,
        branch: repo.defaultBranch,
        files,
        truncated,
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
            : "Failed to load repository file tree.",
      },
      {
        status: status >= 400 && status < 500 ? status : 502,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}

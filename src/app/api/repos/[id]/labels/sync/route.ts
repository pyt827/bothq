import { NextResponse } from "next/server";
import {
  findOwnedActiveRepo,
  NO_STORE_HEADERS,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import {
  createRepoLabel,
  getInstallationAccessToken,
  GithubApiError,
  listRepoLabels,
} from "@/lib/github-app";
import {
  CANONICAL_BOTHQ_LABELS,
  computeLabelCoverage,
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
    const existingLabels = await listRepoLabels(token, repo.owner, repo.name);
    const coverage = computeLabelCoverage(existingLabels.map((l) => l.name));

    const createdLabels: string[] = [];
    for (const missing of coverage.missingLabels) {
      const created = await createRepoLabel(token, repo.owner, repo.name, {
        name: missing.name,
        color: missing.color,
        description: missing.description,
      });
      if (created) {
        createdLabels.push(missing.name);
      }
    }

    invalidateRepoHealthCache(repo.id);

    return NextResponse.json(
      {
        ok: true,
        repoId: repo.id,
        fullName: repo.fullName,
        createdCount: createdLabels.length,
        createdLabels,
        totalCanonical: CANONICAL_BOTHQ_LABELS.length,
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
            : "Failed to sync labels.",
      },
      {
        status: status >= 400 && status < 500 ? status : 502,
        headers: NO_STORE_HEADERS,
      }
    );
  }
}

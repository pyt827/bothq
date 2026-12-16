import { NextResponse } from "next/server";
import {
  findOwnedActiveRepo,
  NO_STORE_HEADERS,
  verifyReadApiAuth,
} from "@/lib/auth-guards";
import {
  getInstallationAccessToken,
  getRepoFileContent,
} from "@/lib/github-app";
import { GITOPS_ALLOWED_CONFIG_FILES } from "@/lib/gitops-config";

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
    const files = await Promise.all(
      GITOPS_ALLOWED_CONFIG_FILES.map(async (spec) => {
        const live = await getRepoFileContent(
          token,
          repo.owner,
          repo.name,
          spec.path,
          repo.defaultBranch
        ).catch(() => null);

        return {
          path: spec.path,
          slug: spec.slug,
          label: spec.label,
          description: spec.description,
          exists: Boolean(live),
          sha: live?.sha ?? null,
          htmlUrl: live?.htmlUrl ?? null,
          content: live?.content ?? spec.starterTemplate,
          starterTemplate: spec.starterTemplate,
        };
      })
    );

    return NextResponse.json(
      {
        ok: true,
        repoId: repo.id,
        fullName: repo.fullName,
        defaultBranch: repo.defaultBranch,
        files,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to load GitOps configuration files." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}

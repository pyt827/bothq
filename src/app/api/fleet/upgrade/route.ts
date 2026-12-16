import { NextResponse } from "next/server";
import {
  findOwnedActiveRepos,
  NO_STORE_HEADERS,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import { validateFleetUpgradeInput } from "@/lib/fleet";
import {
  getInstallationAccessToken,
  GithubApiError,
  upsertRepoVariable,
} from "@/lib/github-app";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  let payload: {
    repoIds?: unknown;
    variableName?: unknown;
    modelValue?: unknown;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const validated = validateFleetUpgradeInput(payload);
  if (!validated.ok) {
    return NextResponse.json(
      { ok: false, error: validated.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { repoIds, variableName, modelValue } = validated.data;
  const ownedRepos = await findOwnedActiveRepos(auth.user.id, repoIds);
  const ownedById = new Map(ownedRepos.map((repo) => [repo.id, repo]));

  const unauthorizedIds = repoIds.filter((id) => !ownedById.has(id));
  if (unauthorizedIds.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        error: "One or more selected repositories are not authorized for your account.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const results = await Promise.all(
    ownedRepos.map(async (repo) => {
      try {
        const token = await getInstallationAccessToken(
          repo.installation.installationId
        );
        await upsertRepoVariable(
          token,
          repo.owner,
          repo.name,
          variableName,
          modelValue
        );
        return {
          repoId: repo.id,
          fullName: repo.fullName,
          ok: true,
          error: null as string | null,
        };
      } catch (error) {
        return {
          repoId: repo.id,
          fullName: repo.fullName,
          ok: false,
          error:
            error instanceof GithubApiError
              ? error.message
              : "Failed to update Actions variable",
        };
      }
    })
  );

  const succeededCount = results.filter((r) => r.ok).length;
  const failedCount = results.length - succeededCount;

  return NextResponse.json(
    {
      ok: true,
      variableName,
      modelValue,
      succeededCount,
      failedCount,
      results,
      updatedAt: new Date().toISOString(),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

import { NextResponse } from "next/server";
import {
  findOwnedActiveRepo,
  NO_STORE_HEADERS,
  verifyReadApiAuth,
} from "@/lib/auth-guards";
import { runRepoHealthCheck } from "@/lib/repo-health-server";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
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

  const url = new URL(request.url);
  const bypassCache = url.searchParams.get("refresh") !== "0";

  try {
    const health = await runRepoHealthCheck(repo, { bypassCache });
    return NextResponse.json(
      {
        ok: true,
        repo: {
          id: repo.id,
          owner: repo.owner,
          name: repo.name,
          fullName: repo.fullName,
          defaultBranch: repo.defaultBranch,
          isPrivate: repo.isPrivate,
        },
        health,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Failed to run repository health check." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}

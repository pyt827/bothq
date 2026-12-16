import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, verifyWriteApiAuth } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";
import { syncInstallationRepos, syncManagedRepo } from "@/lib/sync";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json(
      { ok: false, error: "Missing repository ID" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const db = getDb();
  const repo = await db.managedRepo.findFirst({
    where: {
      id,
      isActive: true,
      installation: {
        userId: auth.user.id,
        suspendedAt: null,
      },
    },
    include: { installation: true },
  });

  if (!repo) {
    return NextResponse.json(
      { ok: false, error: "Repository not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  try {
    // Reconcile installation repo authorization so revoked repos are automatically deactivated
    const membership = await syncInstallationRepos(
      repo.installation.id,
      repo.installation.installationId
    );
    if (!membership.activeRepoIds.includes(repo.id)) {
      return NextResponse.json(
        {
          ok: true,
          repoId: repo.id,
          fullName: repo.fullName,
          revoked: true,
          workItemsSynced: 0,
          agentRunsSynced: 0,
          syncedAt: new Date().toISOString(),
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const summary = await syncManagedRepo(repo.id);
    return NextResponse.json(
      {
        ok: true,
        ...summary,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Repository sync failed" },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}

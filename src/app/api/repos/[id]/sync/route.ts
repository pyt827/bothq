import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isGithubAppConfigured } from "@/lib/github-config";
import { getCurrentUser, isSameOriginRequest } from "@/lib/session";
import { syncManagedRepo } from "@/lib/sync";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  if (!isGithubAppConfigured()) {
    return NextResponse.json(
      { ok: false, error: "GitHub App is not configured" },
      { status: 503 }
    );
  }

  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden cross-origin request" },
      { status: 403 }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Authentication required" },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json(
      { ok: false, error: "Missing repository ID" },
      { status: 400 }
    );
  }

  const db = getDb();
  const repo = await db.managedRepo.findUnique({
    where: { id },
    include: { installation: true },
  });

  if (!repo || repo.installation.userId !== user.id) {
    return NextResponse.json(
      { ok: false, error: "Repository not found" },
      { status: 404 }
    );
  }

  try {
    const summary = await syncManagedRepo(repo.id);
    return NextResponse.json(
      {
        ok: true,
        ...summary,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Repository sync failed" },
      { status: 502 }
    );
  }
}

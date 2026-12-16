import type { User } from "@prisma/client";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isGithubAppConfigured } from "@/lib/github-config";
import { getCurrentUser, isSameOriginRequest } from "@/lib/session";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
} as const;

export type ApiAuthResult =
  | { ok: true; user: User }
  | { ok: false; response: NextResponse };

export async function verifyReadApiAuth(): Promise<ApiAuthResult> {
  if (!isGithubAppConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "GitHub App is not configured" },
        { status: 503, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Authentication required" },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return { ok: true, user };
}

export async function verifyWriteApiAuth(
  request: Request
): Promise<ApiAuthResult> {
  if (!isGithubAppConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "GitHub App is not configured" },
        { status: 503, headers: NO_STORE_HEADERS }
      ),
    };
  }

  if (!isSameOriginRequest(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Forbidden cross-origin request" },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Authentication required" },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return { ok: true, user };
}

export async function findOwnedActiveRepo(repoId: string, userId: string) {
  const db = getDb();
  return db.managedRepo.findFirst({
    where: {
      id: repoId,
      isActive: true,
      installation: {
        userId,
        suspendedAt: null,
      },
    },
    include: {
      installation: true,
    },
  });
}

export async function findOwnedActiveRepos(
  userId: string,
  repoIds?: string[]
) {
  const db = getDb();
  return db.managedRepo.findMany({
    where: {
      isActive: true,
      ...(repoIds ? { id: { in: repoIds } } : {}),
      installation: {
        userId,
        suspendedAt: null,
      },
    },
    include: {
      installation: true,
    },
    orderBy: { fullName: "asc" },
  });
}

export async function findOwnedWorkItem(workItemId: string, userId: string) {
  const db = getDb();
  return db.workItem.findFirst({
    where: {
      id: workItemId,
      repo: {
        isActive: true,
        installation: {
          userId,
          suspendedAt: null,
        },
      },
    },
    include: {
      repo: {
        include: {
          installation: true,
        },
      },
      agentRuns: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });
}

import { NextResponse } from "next/server";
import {
  findOwnedWorkItem,
  NO_STORE_HEADERS,
  verifyWriteApiAuth,
} from "@/lib/auth-guards";
import { getDb } from "@/lib/db";
import {
  createIssueComment,
  getInstallationAccessToken,
  GithubApiError,
} from "@/lib/github-app";

export const dynamic = "force-dynamic";

const MAX_COMMENT_LENGTH = 10_000;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await verifyWriteApiAuth(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const workItem = await findOwnedWorkItem(id, auth.user.id);
  if (!workItem) {
    return NextResponse.json(
      { ok: false, error: "Work item not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let bodyText = "";
  try {
    const payload = (await request.json()) as { body?: unknown };
    if (typeof payload.body === "string") {
      bodyText = payload.body.trim();
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!bodyText) {
    return NextResponse.json(
      { ok: false, error: "Comment body cannot be empty." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (bodyText.length > MAX_COMMENT_LENGTH) {
    return NextResponse.json(
      {
        ok: false,
        error: `Comment body exceeds maximum length (${MAX_COMMENT_LENGTH} characters).`,
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const token = await getInstallationAccessToken(
      workItem.repo.installation.installationId
    );
    const created = await createIssueComment(
      token,
      workItem.repo.owner,
      workItem.repo.name,
      workItem.githubNumber,
      bodyText
    );

    const db = getDb();
    await db.workItem.update({
      where: { id: workItem.id },
      data: { lastSyncedAt: new Date() },
    });

    const authorLogin = created.user?.login ?? auth.user.login;
    const isBot =
      created.user?.type?.toLowerCase() === "bot" ||
      authorLogin.toLowerCase().endsWith("[bot]");

    return NextResponse.json(
      {
        ok: true,
        comment: {
          id: created.id,
          body: created.body,
          htmlUrl: created.html_url,
          createdAt: created.created_at,
          updatedAt: created.updated_at,
          authorLogin,
          authorAvatarUrl: created.user?.avatar_url ?? null,
          isBot,
        },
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
            : "Failed to post comment to GitHub.",
      },
      { status: status >= 400 && status < 500 ? status : 502, headers: NO_STORE_HEADERS }
    );
  }
}

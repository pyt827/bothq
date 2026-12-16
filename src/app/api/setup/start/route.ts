import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isGithubAppConfigured, resolveBaseUrl } from "@/lib/github-config";
import {
  buildGithubAppManifest,
  DEFAULT_MANIFEST_APP_NAME,
} from "@/lib/github-manifest";
import { isSecureCookieContext } from "@/lib/session";

export const dynamic = "force-dynamic";

export const MANIFEST_STATE_COOKIE = "bothq_manifest_state";

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function POST(request: Request) {
  if (isGithubAppConfigured()) {
    return new NextResponse("Not Found", { status: 404 });
  }

  let appName = DEFAULT_MANIFEST_APP_NAME;
  try {
    const formData = await request.formData();
    const submittedName = formData.get("appName");
    if (typeof submittedName === "string" && submittedName.trim()) {
      appName = submittedName.trim().slice(0, 34);
    }
  } catch {
    // Fallback to default app name if no form body was provided
  }

  const baseUrl = resolveBaseUrl(request.headers);
  const manifest = buildGithubAppManifest(baseUrl, appName);
  const state = crypto.randomBytes(24).toString("hex");
  const actionUrl = `https://github.com/settings/apps/new?state=${encodeURIComponent(state)}`;
  const manifestJson = escapeHtmlAttribute(JSON.stringify(manifest));

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Redirecting to GitHub App Manifest…</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #060a12;
        color: #e5edf8;
        font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
      }
      .card {
        max-width: 420px;
        padding: 24px 28px;
        border-radius: 16px;
        border: 1px solid rgba(51, 65, 85, 0.8);
        background: rgba(15, 23, 42, 0.75);
        text-align: center;
      }
      button {
        margin-top: 16px;
        padding: 10px 18px;
        border-radius: 10px;
        border: 1px solid rgba(34, 211, 238, 0.4);
        background: rgba(6, 182, 212, 0.18);
        color: #a5f3fc;
        font-weight: 600;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <p style="margin:0;font-size:14px;color:#94a3b8;">Redirecting to GitHub to create <strong>${escapeHtmlAttribute(manifest.name)}</strong>…</p>
      <form id="manifest-form" method="post" action="${escapeHtmlAttribute(actionUrl)}">
        <input type="hidden" name="manifest" value="${manifestJson}" />
        <button type="submit">Continue to GitHub →</button>
      </form>
    </div>
    <script>
      document.getElementById("manifest-form").submit();
    </script>
  </body>
</html>`;

  const response = new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
    },
  });

  response.cookies.set(MANIFEST_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure: isSecureCookieContext(baseUrl),
  });

  return response;
}

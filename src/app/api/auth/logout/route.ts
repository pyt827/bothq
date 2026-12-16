import { NextResponse } from "next/server";
import { resolveBaseUrl } from "@/lib/github-config";
import { clearSessionCookie, isSameOriginRequest } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden cross-origin request" },
      { status: 403 }
    );
  }

  const baseUrl = resolveBaseUrl(request.headers);
  const accept = request.headers.get("accept") ?? "";
  const wantsJson =
    accept.includes("application/json") && !accept.includes("text/html");

  const response = wantsJson
    ? NextResponse.json(
        { ok: true },
        {
          status: 200,
          headers: { "Cache-Control": "no-store, max-age=0" },
        }
      )
    : NextResponse.redirect(new URL("/?logged_out=1", baseUrl), {
        status: 303,
        headers: { "Cache-Control": "no-store, max-age=0" },
      });

  clearSessionCookie(response, baseUrl, request.headers);
  return response;
}

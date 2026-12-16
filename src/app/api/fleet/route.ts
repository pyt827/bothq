import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, verifyReadApiAuth } from "@/lib/auth-guards";
import { loadUserFleetRows } from "@/lib/fleet-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await verifyReadApiAuth();
  if (!auth.ok) return auth.response;

  const repos = await loadUserFleetRows(auth.user.id);
  return NextResponse.json(
    {
      ok: true,
      repos,
      fetchedAt: new Date().toISOString(),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

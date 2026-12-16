import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MANIFEST_STATE_COOKIE } from "@/app/api/setup/start/route";
import {
  type GeneratedEnvEntry,
  SetupEnvPanel,
} from "@/components/setup-env-panel";
import { isGithubAppConfigured, resolveBaseUrl } from "@/lib/github-config";

export const dynamic = "force-dynamic";

interface ManifestConversionResponse {
  id: number;
  slug: string;
  name: string;
  client_id: string;
  client_secret: string;
  webhook_secret: string;
  pem: string;
  html_url?: string;
}

function safeStateEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface SetupCallbackPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SetupCallbackPage({
  searchParams,
}: SetupCallbackPageProps) {
  if (isGithubAppConfigured()) {
    notFound();
  }

  const params = await searchParams;
  const code = typeof params.code === "string" ? params.code.trim() : "";
  const state = typeof params.state === "string" ? params.state.trim() : "";
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(MANIFEST_STATE_COOKIE)?.value ?? "";

  let errorMessage: string | null = null;
  let conversion: ManifestConversionResponse | null = null;

  if (!code || !state || !expectedState || !safeStateEquals(state, expectedState)) {
    errorMessage =
      "Invalid or expired manifest state. Please restart the setup flow from /setup.";
  } else {
    try {
      const response = await fetch(
        `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
        {
          method: "POST",
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "BotHQ",
            "X-GitHub-Api-Version": "2022-11-28",
          },
          cache: "no-store",
        }
      );

      if (!response.ok) {
        errorMessage = `GitHub rejected the manifest conversion code (HTTP ${response.status}). Codes expire after 1 hour and can only be exchanged once.`;
      } else {
        const data = (await response.json()) as Partial<ManifestConversionResponse>;
        if (
          !data.id ||
          !data.slug ||
          !data.client_id ||
          !data.client_secret ||
          !data.webhook_secret ||
          !data.pem
        ) {
          errorMessage =
            "GitHub returned an incomplete App manifest payload. Please retry from /setup.";
        } else {
          conversion = data as ManifestConversionResponse;
        }
      }
    } catch {
      errorMessage =
        "Unable to reach api.github.com to complete manifest conversion. Please retry from /setup.";
    }
  }

  const reqHeaders = await headers();
  const baseUrl = resolveBaseUrl(reqHeaders);

  const entries: GeneratedEnvEntry[] = conversion
    ? [
        {
          key: "APP_URL",
          value: baseUrl,
          sensitive: false,
          hint: "Canonical public URL for OAuth & webhook callbacks",
        },
        {
          key: "GITHUB_APP_ID",
          value: String(conversion.id),
          sensitive: false,
          hint: "Numeric GitHub App ID",
        },
        {
          key: "GITHUB_APP_SLUG",
          value: conversion.slug,
          sensitive: false,
          hint: "URL slug used for installation links",
        },
        {
          key: "GITHUB_APP_CLIENT_ID",
          value: conversion.client_id,
          sensitive: false,
          hint: "GitHub App OAuth Client ID",
        },
        {
          key: "GITHUB_APP_CLIENT_SECRET",
          value: conversion.client_secret,
          sensitive: true,
          hint: "GitHub App OAuth Client Secret",
        },
        {
          key: "GITHUB_WEBHOOK_SECRET",
          value: conversion.webhook_secret,
          sensitive: true,
          hint: "HMAC-SHA256 webhook verification secret",
        },
        {
          key: "GITHUB_APP_PRIVATE_KEY_BASE64",
          value: Buffer.from(conversion.pem, "utf8").toString("base64"),
          sensitive: true,
          hint: "Single-line Base64-encoded PEM private key",
        },
        {
          key: "SESSION_SECRET",
          value: crypto.randomBytes(32).toString("hex"),
          sensitive: true,
          hint: "Random 256-bit HMAC key for session cookies",
        },
      ]
    : [];

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060a12] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(14,165,233,0.12),_transparent_55%),linear-gradient(to_right,rgba(148,163,184,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.04)_1px,transparent_1px)] bg-[size:100%_100%,36px_36px,36px_36px]"
      />

      <main className="relative mx-auto flex max-w-4xl flex-col gap-8 px-6 py-10 sm:px-8 lg:py-14">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 font-mono text-sm font-bold text-cyan-300"
            >
              BH
            </Link>
            <div>
              <h1 className="text-lg font-semibold text-white">
                BotHQ Setup Callback
              </h1>
              <p className="text-xs text-slate-400">
                GitHub App Manifest conversion &amp; environment generation
              </p>
            </div>
          </div>

          <Link
            href="/setup"
            className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            ← Restart Setup
          </Link>
        </header>

        {errorMessage || !conversion ? (
          <section className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-rose-300">
              Setup Verification Failed
            </p>
            <h2 className="mt-2 text-lg font-semibold text-white">
              Could not complete GitHub App creation
            </h2>
            <p className="mt-2 text-sm text-rose-100/80">{errorMessage}</p>
            <div className="mt-5">
              <Link
                href="/setup"
                className="inline-flex rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30"
              >
                Return to /setup →
              </Link>
            </div>
          </section>
        ) : (
          <SetupEnvPanel
            entries={entries}
            appHtmlUrl={conversion.html_url}
            appSlug={conversion.slug}
          />
        )}
      </main>
    </div>
  );
}

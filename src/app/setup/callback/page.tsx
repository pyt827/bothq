import crypto from "node:crypto";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MANIFEST_STATE_COOKIE } from "@/app/api/setup/start/route";
import {
  type GeneratedEnvEntry,
  SetupEnvPanel,
} from "@/components/setup-env-panel";
import { ThemeToggle } from "@/components/theme-toggle";
import { isGithubAppConfigured, resolveBaseUrl } from "@/lib/github-config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Setup Complete",
  description:
    "GitHub App Manifest conversion complete. Copy your 8 ready-to-use BotHQ environment variables.",
};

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

  if (
    !code ||
    !state ||
    !expectedState ||
    !safeStateEquals(state, expectedState)
  ) {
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
        const data =
          (await response.json()) as Partial<ManifestConversionResponse>;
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
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--btn-primary-bg)] font-mono text-xs font-semibold text-[var(--btn-primary-fg)]"
            >
              BH
            </Link>
            <div>
              <p className="text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                BotHQ Setup Callback
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                GitHub App Manifest conversion &amp; environment generation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/setup"
              className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              ← Restart Setup
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8 sm:px-8 lg:py-12">
        {errorMessage || !conversion ? (
          <section className="badge-danger rounded-2xl p-6">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider">
              Setup Verification Failed
            </p>
            <h1 className="mt-2 text-xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              Could not complete GitHub App creation
            </h1>
            <p className="mt-2 text-sm text-[var(--danger-fg)]">
              {errorMessage}
            </p>
            <div className="mt-5">
              <Link
                href="/setup"
                className="btn-primary inline-flex rounded-lg px-4 py-2 text-xs font-semibold"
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

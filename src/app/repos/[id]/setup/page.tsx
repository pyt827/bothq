import { BoardColumn } from "@prisma/client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import {
  type GitopsEditableFile,
  RepoSetupConsole,
} from "@/components/repo-setup-console";
import { findOwnedActiveRepo } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";
import {
  getInstallationAccessToken,
  getRepoFileContent,
} from "@/lib/github-app";
import { GITOPS_ALLOWED_CONFIG_FILES } from "@/lib/gitops-config";
import { runRepoHealthCheck } from "@/lib/repo-health-server";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

interface RepoSetupPageProps {
  params: Promise<{ id: string }>;
}

export default async function RepoSetupPage({ params }: RepoSetupPageProps) {
  const user = await requireUser();
  const { id } = await params;

  const repo = await findOwnedActiveRepo(id, user.id);
  if (!repo) {
    notFound();
  }

  const db = getDb();
  const token = await getInstallationAccessToken(
    repo.installation.installationId
  );

  const [health, totalSignalsCount, configFiles] = await Promise.all([
    runRepoHealthCheck(repo, { bypassCache: true }),
    db.workItem.count({
      where: {
        column: BoardColumn.SIGNAL_INBOX,
        repo: {
          isActive: true,
          installation: { userId: user.id, suspendedAt: null },
        },
      },
    }),
    Promise.all(
      GITOPS_ALLOWED_CONFIG_FILES.map(
        async (spec): Promise<GitopsEditableFile> => {
          const live = await getRepoFileContent(
            token,
            repo.owner,
            repo.name,
            spec.path,
            repo.defaultBranch
          ).catch(() => null);
          return {
            path: spec.path,
            slug: spec.slug,
            label: spec.label,
            description: spec.description,
            exists: Boolean(live),
            sha: live?.sha ?? null,
            htmlUrl: live?.htmlUrl ?? null,
            content: live?.content ?? spec.starterTemplate,
            starterTemplate: spec.starterTemplate,
          };
        }
      )
    ),
  ]);

  return (
    <div className="min-h-screen bg-[#060a12] text-slate-100">
      <AppNav
        active="repos"
        signalsCount={totalSignalsCount}
        user={{
          login: user.login,
          name: user.name,
          avatarUrl: user.avatarUrl,
          planTier: user.planTier,
        }}
      />

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-cyan-400">
              REPOSITORY HEALTH &amp; GITOPS SETUP
            </p>
            <h1 className="mt-1 font-mono text-2xl font-semibold tracking-tight text-white">
              {repo.fullName}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Default branch:{" "}
              <code className="text-slate-200">{repo.defaultBranch}</code> ·
              6-point readiness check &amp; branch-isolated GitOps PR editor.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Link
              href={`/dashboard?repo=${encodeURIComponent(repo.id)}`}
              className="rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              Open Board
            </Link>
            <Link
              href="/repos"
              className="rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2 font-mono text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              ← All Repos
            </Link>
          </div>
        </header>

        <RepoSetupConsole
          repo={{
            id: repo.id,
            fullName: repo.fullName,
            defaultBranch: repo.defaultBranch,
          }}
          initialHealth={health}
          initialConfigFiles={configFiles}
        />
      </main>
    </div>
  );
}

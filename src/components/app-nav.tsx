/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

interface AppNavProps {
  active: "dashboard" | "signals" | "repos" | "fleet" | "alerts";
  signalsCount: number;
  user: {
    login: string;
    name: string | null;
    avatarUrl: string | null;
    planTier: string;
  };
}

export function AppNav({ active, signalsCount, user }: AppNavProps) {
  function navClass(isActive: boolean): string {
    return isActive
      ? "relative inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
      : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]";
  }

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-nav)] backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--btn-primary-bg)] font-mono text-xs font-semibold tracking-tight text-[var(--btn-primary-fg)]">
              BH
            </span>
            <span className="text-sm font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              BotHQ
            </span>
          </Link>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-1">
            <Link href="/dashboard" className={navClass(active === "dashboard")}>
              Dashboard
            </Link>
            <Link href="/signals" className={navClass(active === "signals")}>
              <span>Signals</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  signalsCount > 0 ? "badge-info" : "badge-neutral"
                }`}
              >
                {signalsCount}
              </span>
            </Link>
            <Link href="/repos" className={navClass(active === "repos")}>
              Repos
            </Link>
            <Link href="/fleet" className={navClass(active === "fleet")}>
              Fleet
            </Link>
            <Link href="/alerts" className={navClass(active === "alerts")}>
              Alerts
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle />

          <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.login}
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-subtle)] font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                {user.login.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
              @{user.login}
            </span>
            <span className="badge-neutral rounded px-1.5 py-0.5 font-mono text-[10px]">
              {user.planTier}
            </span>
          </div>

          <a
            href="/api/auth/github?prompt=select_account"
            className="btn-secondary rounded-lg px-2.5 py-1.5 text-xs font-medium"
          >
            Switch account
          </a>

          <form method="POST" action="/api/auth/logout">
            <button
              type="submit"
              className="btn-ghost rounded-lg px-2.5 py-1.5 text-xs font-medium"
            >
              Logout
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

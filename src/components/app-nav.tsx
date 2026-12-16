/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

interface AppNavProps {
  active: "dashboard" | "signals" | "fleet";
  signalsCount: number;
  user: {
    login: string;
    name: string | null;
    avatarUrl: string | null;
    planTier: string;
  };
}

export function AppNav({ active, signalsCount, user }: AppNavProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#060a12]/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 font-mono text-xs font-bold text-cyan-300">
              BH
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-white">
                BotHQ
              </span>
              <span className="block font-mono text-[10px] text-slate-400">
                Control Plane
              </span>
            </div>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-1.5">
            <Link
              href="/dashboard"
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active === "dashboard"
                  ? "border border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
                  : "border border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              Dashboard
            </Link>
            <Link
              href="/signals"
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active === "signals"
                  ? "border border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
                  : "border border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              <span>Signals</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  signalsCount > 0
                    ? "bg-cyan-500/20 text-cyan-200"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {signalsCount}
              </span>
            </Link>
            <Link
              href="/fleet"
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active === "fleet"
                  ? "border border-cyan-500/35 bg-cyan-500/15 text-cyan-200"
                  : "border border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              Fleet
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.login}
                className="h-6 w-6 rounded-full border border-slate-700 object-cover"
              />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 font-mono text-[10px] text-slate-300">
                {user.login.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="font-mono text-xs text-slate-200">
              @{user.login}
            </span>
            <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {user.planTier}
            </span>
          </div>

          <a
            href="/api/auth/github?prompt=select_account"
            className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
          >
            Switch account
          </a>

          <form method="POST" action="/api/auth/logout">
            <button
              type="submit"
              className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-rose-500/40 hover:text-rose-200"
            >
              Logout
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

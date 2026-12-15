# AGENTS.md — BotHQ Engineering & Multi-Agent Guide

This file is the source of truth for any coding agent (Codex, Claude Code, Gemini CLI, or human contributor) working on **BotHQ** (`pyt827/bothq`).

## Product & Architecture Invariants

- **Zero-Key-Custody**: Never store user LLM API keys in Postgres or commit secrets to the repo. Agent runs consume BYOK secrets directly in GitHub Actions / local environments.
- **Agent-Agnostic**: Model and agent providers are generic (`WorkItem.assigneeAgent`, `AgentRun.agentProvider`, `ModelCatalog`). Do not hardcode a single vendor into the core schema.
- **Dual-Track Distribution**:
  1. **Free Self-Hosted Track**: 1-click Vercel + Neon Postgres Marketplace deployment via `vercel.json` -> `node scripts/build-deploy.mjs` (runs `prisma generate`, idempotent `prisma migrate deploy` when DB env vars exist, and `next build`).
  2. **Official Cloud Track**: Standard `output: "standalone"` Next.js 16 container (`Dockerfile`, `node:22-alpine`, non-root user `nextjs`, `0.0.0.0:8080`, `app.json`) for Google Cloud Run.
- **Stack**: Next.js 16 (App Router + `src/`), TypeScript, Tailwind CSS 4, ESLint (flat config), Vitest, Prisma 7 (`@prisma/adapter-pg` + `pg.Pool`).

## Key Paths

- `prisma/schema.prisma` — 8 core tables (`User`, `GithubInstallation`, `ManagedRepo`, `WorkItem`, `AgentRun`, `ModelCatalog`, `AlertRule`, `WebhookDelivery`) and 3 enums (`PlanTier`, `WorkItemKind`, `BoardColumn`).
- `prisma.config.ts` — Prisma 7 CLI/migration config; resolves `DATABASE_URL_UNPOOLED || DIRECT_URL || DATABASE_URL` with safe offline fallback placeholder.
- `prisma/migrations/0001_init/migration.sql` — Versioned PostgreSQL initial schema migration.
- `scripts/build-deploy.mjs` — Zero-CLI deploy pipeline (`prisma generate` -> conditional `prisma migrate deploy` -> `next build`).
- `src/lib/db.ts` — Next.js global singleton `PrismaClient` backed by `@prisma/adapter-pg` + `pg.Pool`.
- `src/lib/health.ts` & `src/app/api/health/route.ts` — Live health probe (`force-dynamic`) inspecting DB connectivity and `information_schema.tables` count.
- `src/app/page.tsx` — Dark control-plane console sharing `getHealthStatus()`.
- `.github/agent-rules/codex-rules.md` & `.github/workflows/codex-dispatch.yml` — Read/write isolation and 2-round automation cap.

## Verified Validation Commands

Run the full verification suite before committing, opening a PR, or claiming a task is complete:

```bash
npx prisma validate
npx prisma generate
npx next typegen && npx tsc --noEmit
npx eslint .
npx vitest run
node scripts/build-deploy.mjs
```

Notes:
- `node scripts/build-deploy.mjs` MUST succeed cleanly even when no live `DATABASE_URL` is configured (it skips `prisma migrate deploy` and completes `next build`).
- Never use destructive database commands (`prisma migrate reset`, `prisma db push --force-reset`).

## Multi-Agent Workflow Rules

- Use `agent:plan` or `agent:review` for **read-only** analysis (`contents: read`).
- Use `agent:implement` only for scoped **write** tasks on an isolated branch (`codex/issue-<n>-r<round>`), never direct pushes to `main`.
- Respect the hard **2-round cap** (`<!-- bothq-agent-round:1 -->`, `<!-- bothq-agent-round:2 -->`). After 2 rounds without merge, apply `agent:round-limit` and `status:needs-human`.
- Run `./scripts/setup-labels.sh pyt827/bothq` to synchronize the 16 canonical repository labels.

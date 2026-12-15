# BotHQ Codex Agent Rules

These rules govern all automated agent runs (Codex and any compatible coding agent) operating on `pyt827/bothq` or self-hosted forks.

## 1. Zero-Key-Custody Principle
- Never commit, log, echo, or persist user LLM API keys or GitHub App private keys in source code, database tables, migrations, or issue/PR comments.
- Agent execution credentials (e.g., `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) must remain strictly in the repository owner's own CI secrets or local environment.

## 2. Read / Write Isolation
- **Read-only mode (`agent:plan`, `agent:review`)**:
  - Must run with `contents: read` only.
  - Allowed actions: inspect repository files, analyze architecture, propose implementation plans, review PR diffs, and post structured issue/PR comments.
  - Forbidden actions: modifying git refs, committing code, pushing branches, or running destructive commands.
- **Write mode (`agent:implement`)**:
  - Must run in a dedicated job with an isolated branch (`codex/issue-<n>-r<round>`).
  - Never push directly to `main`. Always open or update a Pull Request for human review.
  - Keep changes strictly scoped to the issue's Acceptance Criteria.

## 3. Hard 2-Round Automation Cap
- Each issue or PR is capped at **2 automated agent rounds** (`<!-- bothq-agent-round:1 -->` and `<!-- bothq-agent-round:2 -->`).
- If an issue is not resolved after Round 2, stop automated retries, apply `agent:round-limit` and `status:needs-human`, and summarize blockers for a human maintainer.

## 4. Database & Deployment Safety
- Maintain 100% standard Next.js 16 (App Router + `src/`) + Prisma 7 (`@prisma/adapter-pg` + `pg`) compatibility.
- Preserve zero-CLI one-click Vercel + Neon deployment (`scripts/build-deploy.mjs`, `vercel.json`, `prisma.config.ts`) and Google Cloud Run container portability (`output: "standalone"`, `Dockerfile`, `app.json`).
- Never use destructive migration commands (`prisma migrate reset`, `prisma db push --force-reset`) in scripts or CI.
- Any schema change must include a versioned SQL migration under `prisma/migrations/` and pass `npx prisma validate`.

## 5. Mandatory Verification Before Opening/Updating a PR
Every write-mode PR must pass all checks defined in `AGENTS.md`:
1. `npx prisma validate`
2. `npx prisma generate`
3. `npx next typegen && npx tsc --noEmit`
4. `npx eslint .`
5. `npx vitest run`
6. `node scripts/build-deploy.mjs` (must succeed cleanly even without a live database URL)

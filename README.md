# BotHQ

**Zero-Key-Custody · Agent-Agnostic Multi-Agent Control Plane**

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fpyt827%2Fbothq&project-name=bothq&repository-name=bothq-selfhost&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)
[![Run on Google Cloud](https://deploy.cloud.run/button.svg)](https://deploy.cloud.run/?git_repo=https://github.com/pyt827/bothq)

---

## One-Click Deployment (Zero CLI)

### Free Self-Hosted Track — Vercel + Neon Postgres (Recommended for Individuals)
Click **Deploy with Vercel** above:
1. Vercel automatically clones `pyt827/bothq` to your GitHub account (`bothq-selfhost`).
2. Vercel Marketplace provisions a free **Neon Postgres** database and injects `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. During build, `scripts/build-deploy.mjs` automatically runs `prisma generate`, executes idempotent `prisma migrate deploy` to create all 8 core tables, and builds the Next.js 16 app.
4. Open your live HTTPS URL (or `GET /api/health`) to verify `db: "connected"` and `tablesCount: 8`.

### Managed / Cloud Track — Google Cloud Run (Docker Standalone)
Click **Run on Google Cloud** above (backed by [`Dockerfile`](./Dockerfile) and [`app.json`](./app.json), listening on `0.0.0.0:8080` as a non-root container user) or build and deploy your own image:

```bash
docker build -t bothq:latest .
docker run -p 8080:8080 \
  -e APP_MODE=cloud \
  -e DATABASE_URL="postgresql://..." \
  bothq:latest
```

---

## Architecture Highlights

- **Zero-Key-Custody**: BotHQ never stores user LLM API keys in its database. Coding agents run inside your own GitHub Actions / local runner using your own secrets.
- **Agent-Agnostic**: Orchestrate Codex, Claude Code, Gemini CLI, or custom agents through unified `WorkItem` columns (`SIGNAL_INBOX` -> `TRIAGE` -> `READY` -> `IN_PROGRESS` -> `IN_REVIEW` -> `NEEDS_HUMAN` -> `DONE`) and `AgentRun` telemetry.
- **Standard Stack**: 100% standard **Next.js 16** (App Router + `src/` + `output: "standalone"`), **Tailwind CSS 4**, **Prisma 7** (`@prisma/adapter-pg` + `pg.Pool`), and **Vitest**.
- **Built-in Multi-Agent Guardrails**: Read/write job isolation (`agent:plan` / `agent:review` vs `agent:implement`) and a hard **2-round automation cap** (`agent:round-limit` -> `status:needs-human`) via [`.github/workflows/codex-dispatch.yml`](./.github/workflows/codex-dispatch.yml).

---

## Local Development

```bash
cp .env.example .env
npm install
npx prisma generate
npm run dev
```

Visit `http://localhost:3000` for the live self-check console or `http://localhost:3000/api/health` for the JSON probe.

### Verification Commands

```bash
npx prisma validate
npx prisma generate
npx next typegen && npx tsc --noEmit
npx eslint .
npx vitest run
node scripts/build-deploy.mjs
```

### Initialize Repository Labels (16 Labels)

```bash
./scripts/setup-labels.sh pyt827/bothq
```

---

## Core Data Model (8 Tables)

- `User` — Accounts and plan tier (`FREE` / `PRO` / `TEAM`)
- `GithubInstallation` — Connected GitHub App installations (Day 2)
- `ManagedRepo` — Repositories onboarded to the control plane
- `WorkItem` — Issues & PRs tracked across the 7-column agent board
- `AgentRun` — Individual agent execution rounds, mode, status, tokens, and cost
- `ModelCatalog` — Supported LLM providers and pricing metadata
- `AlertRule` — Escalation rules (e.g. `NEEDS_HUMAN`, round limit, run failures)
- `WebhookDelivery` — Idempotent GitHub webhook delivery audit log

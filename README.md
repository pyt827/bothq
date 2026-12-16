# BotHQ

**Zero-Key-Custody · Agent-Agnostic Multi-Agent Control Plane**

Orchestrate Codex, Claude Code, Gemini CLI, and custom coding agents across GitHub Issues & Pull Requests with a real-time cross-repo Kanban board, Signal Inbox, read/write isolation, and a hard 2-round automation cap — without ever storing your LLM API keys in our database.

---

## Get Started

### Option 1: Official Managed Cloud — BotHQ Cloud (30-Second Sign-In)
No setup, no infrastructure management. Sign in directly with GitHub and connect your repositories in 30 seconds:

- **Launch BotHQ Cloud**: [https://bothq.dev](https://bothq.dev)

### Option 2: Open-Source Self-Host (Vercel + Neon Free Tier)
Deploy your own isolated instance with zero CLI commands:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fpyt827%2Fbothq&project-name=bothq&repository-name=bothq-selfhost&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%5D)

1. Click **Deploy with Vercel** above — Vercel clones `pyt827/bothq`, provisions a free **Neon Postgres** database (`DATABASE_URL` + `DATABASE_URL_UNPOOLED`), and automatically creates all 8 tables via `scripts/build-deploy.mjs`.
2. Open `https://<your-deployment>/setup` to run the built-in **1-click GitHub App Manifest Wizard** (requests only 10 minimal scopes with **Secrets: No access**).
3. Copy the generated 8 environment variables into Vercel Project Settings and redeploy. `/setup` locks automatically with HTTP 404, and **Sign in with GitHub** activates on `/`.

> **Container / Cloud Run Track**: This repository also ships a standard multi-stage [`Dockerfile`](./Dockerfile) (`output: "standalone"`, `node:22-alpine`, non-root user `nextjs`, listening on `0.0.0.0:8080`) for any container runtime or Google Cloud Run.

---

## Core Capabilities

- **Zero-Key-Custody**: BotHQ never requests GitHub `secrets` permission and never stores user LLM API keys in Postgres. Coding agents execute inside your own GitHub Actions / runners using your own BYOK secrets.
- **1-Click GitHub App Manifest Setup (`/setup`)**: Registers callbacks, webhooks, and minimal permissions automatically, then locks itself (`404`) once configured.
- **Real-Time Cross-Repo Control Plane (`/dashboard` & `/signals`)**:
  - Live webhook state machine (`x-hub-signature-256` HMAC verification + `WebhookDelivery` idempotency) and on-demand repository sync (`POST /api/repos/[id]/sync`).
  - 6-column Kanban board (`Triage` → `Ready` → `In Progress` → `In Review` → `Needs Human` → `Done`) plus dedicated **Signal Inbox** (`/signals`) for `type:intel-report` and `type:traffic-report`.
- **Standard Stack**: 100% standard **Next.js 16** (App Router + `src/`), **Tailwind CSS 4**, **Prisma 7** (`@prisma/adapter-pg` + `pg.Pool`), Node built-in `node:crypto` + native `fetch`, and **Vitest**.

---

## Local Development

```bash
cp .env.example .env
npm install
npx prisma generate
npm run dev
```

Visit `http://localhost:3000` for the status console, `http://localhost:3000/setup` for the GitHub App wizard, or `http://localhost:3000/api/health` for the live JSON probe.

### Verification Commands

```bash
npx prisma validate
npx prisma generate
npx next typegen && npx tsc --noEmit
npx eslint .
npx vitest run
npm run build
```

### Initialize Repository Labels (16 Labels)

```bash
./scripts/setup-labels.sh pyt827/bothq
```

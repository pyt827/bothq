export interface GitopsConfigFileSpec {
  path: string;
  slug: string;
  label: string;
  description: string;
  starterTemplate: string;
}

export const GITOPS_ALLOWED_CONFIG_FILES: readonly GitopsConfigFileSpec[] = [
  {
    path: "AGENTS.md",
    slug: "agents-md",
    label: "AGENTS.md",
    description:
      "Primary architecture invariants, key paths, and verified validation commands for all coding agents.",
    starterTemplate: `# AGENTS.md

## Product & Architecture Invariants
- Zero-Key-Custody: keep API secrets strictly in GitHub Actions Secrets or local environment.
- Keep all automated writes scoped to feature branches and Pull Requests.

## Verified Validation Commands
\`\`\`bash
npm run lint
npm test
npm run build
\`\`\`
`,
  },
  {
    path: ".github/agent-rules/codex-rules.md",
    slug: "codex-rules",
    label: "codex-rules.md",
    description:
      "Read/write permission isolation, hard 2-round automation cap, and PR verification rules.",
    starterTemplate: `# Agent Rules

1. Never store or print secrets in source code, database tables, or issue comments.
2. Read-only jobs (\`agent:plan\`, \`agent:review\`) must never modify repository files.
3. Write jobs (\`agent:implement\`) must open a PR on an isolated branch and respect the 2-round cap.
`,
  },
  {
    path: ".github/agent-rules/intel-watchlist.md",
    slug: "intel-watchlist",
    label: "intel-watchlist.md",
    description:
      "Topics, competitors, dependencies, and metrics monitored by automated signal intelligence workflows.",
    starterTemplate: `# Intel Watchlist

## Tracked Ecosystem & Competitors
- Upstream frameworks & runtime releases
- Key competitor launches and pricing shifts

## Priority Escalation Rules
- Tag urgent breaking changes or traffic anomalies with \`type:intel-report\` + \`priority:p0\`.
- Tag weekly trend digests with \`type:traffic-report\` + \`priority:p2\`.
`,
  },
] as const;

export const MAX_GITOPS_FILE_BYTES = 100_000;

export function getGitopsConfigFileSpec(
  rawPath: unknown
): GitopsConfigFileSpec | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  // Hard rejection of any traversal, backslash, control char, or URL-encoded path segment
  if (
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/") ||
    trimmed.includes("\0") ||
    /%2e|%2f|%5c/i.test(trimmed)
  ) {
    return null;
  }

  return (
    GITOPS_ALLOWED_CONFIG_FILES.find((spec) => spec.path === trimmed) ?? null
  );
}

export function isAllowedGitopsConfigPath(rawPath: unknown): boolean {
  return getGitopsConfigFileSpec(rawPath) !== null;
}

export interface ValidatedGitopsUpdate {
  spec: GitopsConfigFileSpec;
  content: string;
  commitMessage: string;
  prTitle: string;
  branchName: string;
}

export type ValidateGitopsUpdateResult =
  | { ok: true; data: ValidatedGitopsUpdate }
  | { ok: false; error: string };

export function validateGitopsConfigUpdate(
  input: {
    path?: unknown;
    content?: unknown;
    commitMessage?: unknown;
  },
  timestampMs: number = Date.now()
): ValidateGitopsUpdateResult {
  const spec = getGitopsConfigFileSpec(input.path);
  if (!spec) {
    return {
      ok: false,
      error:
        "Path is not in the 3-file GitOps allowlist (AGENTS.md, .github/agent-rules/codex-rules.md, .github/agent-rules/intel-watchlist.md).",
    };
  }

  if (typeof input.content !== "string" || !input.content.trim()) {
    return { ok: false, error: "File content cannot be empty." };
  }

  if (Buffer.byteLength(input.content, "utf8") > MAX_GITOPS_FILE_BYTES) {
    return {
      ok: false,
      error: `File content exceeds maximum allowed size (${MAX_GITOPS_FILE_BYTES} bytes).`,
    };
  }

  const customMessage =
    typeof input.commitMessage === "string"
      ? input.commitMessage.trim().replace(/[\r\n]+/g, " ").slice(0, 120)
      : "";

  const commitMessage =
    customMessage || `chore(gitops): update ${spec.path} via BotHQ`;
  const prTitle = customMessage || `chore(gitops): update ${spec.path}`;
  const branchName = `bothq/config-${spec.slug}-${Math.floor(timestampMs / 1000)}`;

  return {
    ok: true,
    data: {
      spec,
      content: input.content,
      commitMessage,
      prTitle,
      branchName,
    },
  };
}

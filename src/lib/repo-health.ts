export interface CanonicalLabelSpec {
  name: string;
  color: string;
  description: string;
}

// Mirrors scripts/setup-labels.sh verbatim (16 canonical BotHQ orchestration labels)
export const CANONICAL_BOTHQ_LABELS: readonly CanonicalLabelSpec[] = [
  // 1-5: Board / Workflow status
  {
    name: "status:signal-inbox",
    color: "64748b",
    description: "Incoming signal awaiting initial triage",
  },
  {
    name: "status:triage",
    color: "0ea5e9",
    description: "Under scoping and triage",
  },
  {
    name: "status:ready",
    color: "22c55e",
    description: "Scoped and ready for execution",
  },
  {
    name: "status:in-review",
    color: "a855f7",
    description: "PR opened and awaiting review",
  },
  {
    name: "status:needs-human",
    color: "ef4444",
    description: "Requires human decision or intervention",
  },

  // 6-9: Agent dispatch & safety controls
  {
    name: "agent:plan",
    color: "3b82f6",
    description: "Trigger read-only agent analysis and plan",
  },
  {
    name: "agent:implement",
    color: "f59e0b",
    description: "Trigger isolated write-mode agent execution",
  },
  {
    name: "agent:review",
    color: "8b5cf6",
    description: "Trigger read-only automated PR review",
  },
  {
    name: "agent:round-limit",
    color: "dc2626",
    description: "Reached max 2 automated agent rounds",
  },

  // 10-13: Work item type
  {
    name: "type:feature",
    color: "10b981",
    description: "New feature or capability",
  },
  {
    name: "type:bug",
    color: "e11d48",
    description: "Bug report or regression",
  },
  {
    name: "type:agent-task",
    color: "6366f1",
    description: "Scoped task for multi-agent execution",
  },
  {
    name: "type:chore",
    color: "94a3b8",
    description: "Maintenance, CI, dependencies, or docs",
  },

  // 14-16: Priority
  {
    name: "priority:p0",
    color: "b91c1c",
    description: "Critical blocker",
  },
  {
    name: "priority:p1",
    color: "ea580c",
    description: "High priority",
  },
  {
    name: "priority:p2",
    color: "ca8a04",
    description: "Normal priority",
  },
] as const;

export const BOOTSTRAP_CORE_FILES = [
  "AGENTS.md",
  ".github/agent-rules/codex-rules.md",
  ".github/workflows/codex-dispatch.yml",
] as const;

export type BootstrapCoreFilePath = (typeof BOOTSTRAP_CORE_FILES)[number];

export interface LabelCoverageResult {
  totalRequired: number;
  existingNames: string[];
  missingLabels: CanonicalLabelSpec[];
  isComplete: boolean;
}

export function computeLabelCoverage(
  existingLabelNames: ReadonlyArray<string>
): LabelCoverageResult {
  const existingSet = new Set(
    existingLabelNames.map((name) => name.trim().toLowerCase()).filter(Boolean)
  );
  const existingNames: string[] = [];
  const missingLabels: CanonicalLabelSpec[] = [];

  for (const label of CANONICAL_BOTHQ_LABELS) {
    if (existingSet.has(label.name.toLowerCase())) {
      existingNames.push(label.name);
    } else {
      missingLabels.push(label);
    }
  }

  return {
    totalRequired: CANONICAL_BOTHQ_LABELS.length,
    existingNames,
    missingLabels,
    isComplete: missingLabels.length === 0,
  };
}

export interface RepoHealthEvaluationInput {
  fullName: string;
  existingLabelNames: ReadonlyArray<string>;
  hasDispatchWorkflow: boolean;
  hasAgentsMd: boolean;
  hasCodexRules: boolean;
  hasWatchlistFile: boolean;
  canActionsCreatePr: boolean | null;
  codexModelVar: string | null;
  codexAstraModelVar: string | null;
  checkedAtIso?: string;
}

export interface RepoHealthCheckItem {
  key:
    | "labels"
    | "dispatch_workflow"
    | "agent_rules"
    | "intel_watchlist"
    | "actions_pr_permission"
    | "model_variables";
  title: string;
  status: "pass" | "warn" | "fail";
  summary: string;
}

export interface RepoHealthReport {
  fullName: string;
  scorePercent: number;
  passedCount: number;
  totalChecks: 6;
  status: "healthy" | "partial" | "needs_setup";
  labels: LabelCoverageResult;
  hasDispatchWorkflow: boolean;
  hasAgentsMd: boolean;
  hasCodexRules: boolean;
  hasWatchlistFile: boolean;
  canActionsCreatePr: boolean | null;
  actionsSettingsUrl: string;
  codexModelVar: string | null;
  codexAstraModelVar: string | null;
  missingBootstrapFiles: BootstrapCoreFilePath[];
  secretsReminder: string;
  checks: RepoHealthCheckItem[];
  lastHealthCheckAt: string;
}

export function evaluateRepoHealth(
  input: RepoHealthEvaluationInput
): RepoHealthReport {
  const labels = computeLabelCoverage(input.existingLabelNames);
  const hasRulesPair = input.hasAgentsMd && input.hasCodexRules;
  const hasAnyModelVar = Boolean(
    input.codexModelVar?.trim() || input.codexAstraModelVar?.trim()
  );

  const missingBootstrapFiles: BootstrapCoreFilePath[] = [];
  if (!input.hasAgentsMd) missingBootstrapFiles.push("AGENTS.md");
  if (!input.hasCodexRules) {
    missingBootstrapFiles.push(".github/agent-rules/codex-rules.md");
  }
  if (!input.hasDispatchWorkflow) {
    missingBootstrapFiles.push(".github/workflows/codex-dispatch.yml");
  }

  const actionsSettingsUrl = `https://github.com/${input.fullName}/settings/actions`;

  const checks: RepoHealthCheckItem[] = [
    {
      key: "labels",
      title: "16 Canonical Orchestration Labels",
      status: labels.isComplete
        ? "pass"
        : labels.existingNames.length > 0
          ? "warn"
          : "fail",
      summary: labels.isComplete
        ? "All 16 BotHQ workflow, agent, type, and priority labels present."
        : `${labels.existingNames.length}/16 present · ${labels.missingLabels.length} missing.`,
    },
    {
      key: "dispatch_workflow",
      title: "Dispatch Workflow (.github/workflows/codex-dispatch.yml)",
      status: input.hasDispatchWorkflow ? "pass" : "fail",
      summary: input.hasDispatchWorkflow
        ? "Read/write isolated 2-round dispatch workflow detected."
        : "Missing .github/workflows/codex-dispatch.yml.",
    },
    {
      key: "agent_rules",
      title: "Agent Rules (AGENTS.md & codex-rules.md)",
      status: hasRulesPair
        ? "pass"
        : input.hasAgentsMd || input.hasCodexRules
          ? "warn"
          : "fail",
      summary: hasRulesPair
        ? "Both AGENTS.md and .github/agent-rules/codex-rules.md exist."
        : `Missing: ${[
            !input.hasAgentsMd ? "AGENTS.md" : null,
            !input.hasCodexRules ? ".github/agent-rules/codex-rules.md" : null,
          ]
            .filter(Boolean)
            .join(", ")}.`,
    },
    {
      key: "intel_watchlist",
      title: "Intel Watchlist (.github/agent-rules/intel-watchlist.md)",
      status: input.hasWatchlistFile ? "pass" : "warn",
      summary: input.hasWatchlistFile
        ? "Signal intelligence watchlist configured."
        : "Optional watchlist file not yet created — edit below via GitOps PR.",
    },
    {
      key: "actions_pr_permission",
      title: "GitHub Actions Pull Request Permission",
      status:
        input.canActionsCreatePr === true
          ? "pass"
          : input.canActionsCreatePr === false
            ? "fail"
            : "warn",
      summary:
        input.canActionsCreatePr === true
          ? "Allow GitHub Actions to create and approve pull requests is enabled."
          : input.canActionsCreatePr === false
            ? "Disabled in GitHub Actions settings — enable so agents can open PRs."
            : "Could not inspect Actions workflow permissions (check repository Actions settings).",
    },
    {
      key: "model_variables",
      title: "Model Variables (CODEX_MODEL / CODEX_ASTRA_MODEL)",
      status: hasAnyModelVar ? "pass" : "warn",
      summary: hasAnyModelVar
        ? [
            input.codexAstraModelVar
              ? `CODEX_ASTRA_MODEL=${input.codexAstraModelVar}`
              : null,
            input.codexModelVar ? `CODEX_MODEL=${input.codexModelVar}` : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : "No model Actions variables set yet — configure on /fleet.",
    },
  ];

  const passedCount = checks.filter((c) => c.status === "pass").length;
  const scorePercent = Math.round((passedCount / 6) * 100);
  const status: RepoHealthReport["status"] =
    passedCount >= 5 ? "healthy" : passedCount >= 3 ? "partial" : "needs_setup";

  return {
    fullName: input.fullName,
    scorePercent,
    passedCount,
    totalChecks: 6,
    status,
    labels,
    hasDispatchWorkflow: input.hasDispatchWorkflow,
    hasAgentsMd: input.hasAgentsMd,
    hasCodexRules: input.hasCodexRules,
    hasWatchlistFile: input.hasWatchlistFile,
    canActionsCreatePr: input.canActionsCreatePr,
    actionsSettingsUrl,
    codexModelVar: input.codexModelVar,
    codexAstraModelVar: input.codexAstraModelVar,
    missingBootstrapFiles,
    secretsReminder:
      "Configure your BYOK LLM key (e.g. OPENAI_API_KEY) directly in GitHub Repository Secrets. BotHQ never reads or stores Secrets.",
    checks,
    lastHealthCheckAt: input.checkedAtIso ?? new Date().toISOString(),
  };
}

export function buildBootstrapTemplates(
  repoFullName: string
): Record<BootstrapCoreFilePath, string> {
  return {
    "AGENTS.md": `# AGENTS.md — ${repoFullName}

This file defines repository guardrails and verification commands for automated coding agents managed by BotHQ.

## Core Guardrails
- Keep LLM API keys strictly in GitHub Actions Secrets (Zero-Key-Custody).
- Use \`agent:plan\` / \`agent:review\` for read-only analysis (\`contents: read\`).
- Use \`agent:implement\` only on isolated branches (\`codex/issue-<n>-r<round>\`) via Pull Request — never push directly to the default branch.
- Respect the hard **2-round cap** (\`agent:round-limit\` -> \`status:needs-human\`).

## Verification Checklist
Update these commands to match your project stack:

\`\`\`bash
# npm run lint
# npm run typecheck
# npm test
# npm run build
\`\`\`
`,
    ".github/agent-rules/codex-rules.md": `# Agent Orchestration Rules (${repoFullName})

1. **Zero-Key-Custody**: Never commit, print, or store API keys in code, comments, or database tables.
2. **Read / Write Isolation**: Read-only triage jobs run with \`contents: read\`. Write jobs always open a draft Pull Request on an isolated branch.
3. **2-Round Automation Cap**: After 2 automated rounds without merge, stop retries and label \`agent:round-limit\` + \`status:needs-human\`.
4. **Scoped Changes**: Restrict edits strictly to the task objective and \`Allowed Files\` listed in the issue.
5. **Verification First**: Run project lint, typecheck, and unit tests before committing or updating a PR.
`,
    ".github/workflows/codex-dispatch.yml": `name: BotHQ Codex Dispatch

on:
  issues:
    types: [labeled]
  pull_request:
    types: [labeled]

concurrency:
  group: bothq-codex-\${{ github.event.issue.number || github.event.pull_request.number }}
  cancel-in-progress: false

permissions: {}

jobs:
  guard:
    runs-on: ubuntu-latest
    permissions:
      issues: read
      pull-requests: read
    outputs:
      allow: \${{ steps.check.outputs.allow }}
      mode: \${{ steps.check.outputs.mode }}
      issue_number: \${{ steps.check.outputs.issue_number }}
      next_round: \${{ steps.check.outputs.next_round }}
    steps:
      - id: check
        uses: actions/github-script@v7
        with:
          script: |
            const label = context.payload.label?.name || "";
            const issueNumber = context.payload.issue?.number || context.payload.pull_request?.number;
            const mode = label === "agent:implement" ? "write" : (label === "agent:plan" || label === "agent:review") ? "read" : "";
            if (!mode || !issueNumber) {
              core.setOutput("allow", "false");
              return;
            }
            const comments = await github.paginate(github.rest.issues.listComments, {
              owner: context.repo.owner,
              repo: context.repo.repo,
              issue_number: issueNumber,
              per_page: 100,
            });
            let rounds = 0;
            for (const c of comments) {
              const m = (c.body || "").match(/<!--\\s*bothq-agent-round:(\\d+)\\s*-->/);
              if (m) rounds = Math.max(rounds, Number(m[1]));
            }
            if (rounds >= 2) {
              core.setOutput("allow", "false");
              return;
            }
            core.setOutput("allow", "true");
            core.setOutput("mode", mode);
            core.setOutput("issue_number", String(issueNumber));
            core.setOutput("next_round", String(rounds + 1));

  codex_readonly:
    needs: guard
    if: needs.guard.outputs.allow == 'true' && needs.guard.outputs.mode == 'read'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      issues: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - name: Run read-only pass (BYOK OPENAI_API_KEY)
        env:
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
          CODEX_MODEL: \${{ vars.CODEX_ASTRA_MODEL || vars.CODEX_MODEL || 'gpt-6.3-astra' }}
        run: |
          echo "Configure your preferred coding agent CLI here with model=$CODEX_MODEL (read-only)."

  codex_write:
    needs: guard
    if: needs.guard.outputs.allow == 'true' && needs.guard.outputs.mode == 'write'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      issues: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - name: Run isolated write pass (BYOK OPENAI_API_KEY)
        env:
          OPENAI_API_KEY: \${{ secrets.OPENAI_API_KEY }}
          CODEX_MODEL: \${{ vars.CODEX_ASTRA_MODEL || vars.CODEX_MODEL || 'gpt-6.3-astra' }}
        run: |
          echo "Configure your isolated branch implementation agent here with model=$CODEX_MODEL."
`,
  };
}

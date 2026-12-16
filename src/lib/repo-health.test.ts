import { describe, expect, it } from "vitest";
import { filterRepoFileTreePaths } from "@/lib/github-app";
import {
  CANONICAL_BOTHQ_LABELS,
  computeLabelCoverage,
  evaluateRepoHealth,
} from "@/lib/repo-health";

describe("repo health evaluation and 16-label gap detection", () => {
  it("defines exactly 16 canonical BotHQ labels and computes case-insensitive coverage", () => {
    expect(CANONICAL_BOTHQ_LABELS).toHaveLength(16);

    const partial = computeLabelCoverage([
      "status:ready",
      "PRIORITY:P0",
      "unrelated-label",
    ]);
    expect(partial.totalRequired).toBe(16);
    expect(partial.existingNames).toEqual(["status:ready", "priority:p0"]);
    expect(partial.missingLabels).toHaveLength(14);
    expect(partial.isComplete).toBe(false);

    const full = computeLabelCoverage(CANONICAL_BOTHQ_LABELS.map((l) => l.name));
    expect(full.isComplete).toBe(true);
    expect(full.missingLabels).toHaveLength(0);
  });

  it("scores 100% healthy when all 6 checks pass", () => {
    const report = evaluateRepoHealth({
      fullName: "acme/web-app",
      existingLabelNames: CANONICAL_BOTHQ_LABELS.map((l) => l.name),
      hasDispatchWorkflow: true,
      hasAgentsMd: true,
      hasCodexRules: true,
      hasWatchlistFile: true,
      canActionsCreatePr: true,
      codexModelVar: "gpt-6.2-sol",
      codexAstraModelVar: "gpt-6.3-astra",
      checkedAtIso: "2026-12-16T15:00:00.000Z",
    });

    expect(report.passedCount).toBe(6);
    expect(report.totalChecks).toBe(6);
    expect(report.scorePercent).toBe(100);
    expect(report.status).toBe("healthy");
    expect(report.missingBootstrapFiles).toEqual([]);
    expect(report.actionsSettingsUrl).toBe(
      "https://github.com/acme/web-app/settings/actions"
    );
  });

  it("flags needs_setup and lists missing bootstrap files when uninitialized", () => {
    const report = evaluateRepoHealth({
      fullName: "acme/new-repo",
      existingLabelNames: [],
      hasDispatchWorkflow: false,
      hasAgentsMd: true,
      hasCodexRules: false,
      hasWatchlistFile: false,
      canActionsCreatePr: false,
      codexModelVar: null,
      codexAstraModelVar: null,
    });

    expect(report.passedCount).toBe(0);
    expect(report.scorePercent).toBe(0);
    expect(report.status).toBe("needs_setup");
    expect(report.missingBootstrapFiles).toEqual([
      ".github/agent-rules/codex-rules.md",
      ".github/workflows/codex-dispatch.yml",
    ]);
    expect(report.checks.find((c) => c.key === "actions_pr_permission")?.status).toBe(
      "fail"
    );
  });

  it("filters noisy directories, lockfiles, and binary assets from file trees", () => {
    const filtered = filterRepoFileTreePaths([
      "src/app/page.tsx",
      "node_modules/react/index.js",
      ".next/server/app.js",
      ".git/HEAD",
      "package-lock.json",
      "public/logo.png",
      "AGENTS.md",
      "src/lib/alerts.ts",
    ]);

    expect(filtered).toEqual([
      "AGENTS.md",
      "src/app/page.tsx",
      "src/lib/alerts.ts",
    ]);
  });
});

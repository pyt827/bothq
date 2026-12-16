import { describe, expect, it } from "vitest";
import {
  GITOPS_ALLOWED_CONFIG_FILES,
  isAllowedGitopsConfigPath,
  validateGitopsConfigUpdate,
} from "@/lib/gitops-config";

describe("GitOps 3-file config allowlist and traversal protection", () => {
  it("allows only the 3 canonical config files", () => {
    expect(GITOPS_ALLOWED_CONFIG_FILES.map((f) => f.path)).toEqual([
      "AGENTS.md",
      ".github/agent-rules/codex-rules.md",
      ".github/agent-rules/intel-watchlist.md",
    ]);

    expect(isAllowedGitopsConfigPath("AGENTS.md")).toBe(true);
    expect(
      isAllowedGitopsConfigPath(".github/agent-rules/codex-rules.md")
    ).toBe(true);
    expect(
      isAllowedGitopsConfigPath(".github/agent-rules/intel-watchlist.md")
    ).toBe(true);
  });

  it("blocks path traversal, encoded paths, absolute paths, and arbitrary repository files", () => {
    expect(isAllowedGitopsConfigPath("../AGENTS.md")).toBe(false);
    expect(isAllowedGitopsConfigPath("/AGENTS.md")).toBe(false);
    expect(
      isAllowedGitopsConfigPath(".github/agent-rules/../../package.json")
    ).toBe(false);
    expect(
      isAllowedGitopsConfigPath(".github%2fagent-rules%2fcodex-rules.md")
    ).toBe(false);
    expect(isAllowedGitopsConfigPath(".github\\agent-rules\\codex-rules.md")).toBe(
      false
    );
    expect(isAllowedGitopsConfigPath("package.json")).toBe(false);
    expect(isAllowedGitopsConfigPath(".env")).toBe(false);
    expect(
      isAllowedGitopsConfigPath(".github/workflows/codex-dispatch.yml")
    ).toBe(false);
  });

  it("produces an isolated bothq/config-* branch plan for valid updates and rejects invalid payloads", () => {
    const valid = validateGitopsConfigUpdate(
      {
        path: ".github/agent-rules/intel-watchlist.md",
        content: "# Watchlist\n- Next.js 16\n",
        commitMessage: "chore: add Next.js 16 to watchlist",
      },
      1_700_000_000_000
    );

    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.branchName).toBe(
        "bothq/config-intel-watchlist-1700000000"
      );
      expect(valid.data.commitMessage).toBe("chore: add Next.js 16 to watchlist");
      expect(valid.data.spec.path).toBe(
        ".github/agent-rules/intel-watchlist.md"
      );
    }

    expect(
      validateGitopsConfigUpdate({
        path: "AGENTS.md",
        content: "   ",
      }).ok
    ).toBe(false);

    expect(
      validateGitopsConfigUpdate({
        path: "src/lib/db.ts",
        content: "hacked",
      }).ok
    ).toBe(false);
  });
});

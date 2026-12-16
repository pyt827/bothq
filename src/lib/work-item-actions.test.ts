import { describe, expect, it } from "vitest";
import { planWorkItemAction } from "@/lib/work-item-actions";

describe("planWorkItemAction", () => {
  it("plans codex_fix with optional extra instruction", () => {
    const plain = planWorkItemAction({
      action: "codex_fix",
      kind: "PR",
      state: "open",
      currentLabels: ["status:in-review"],
    });
    expect(plain.ok).toBe(true);
    if (plain.ok) {
      expect(plain.plan.commentBody).toBe("/codex-fix");
    }

    const withNote = planWorkItemAction({
      action: "codex_fix",
      kind: "PR",
      state: "open",
      currentLabels: [],
      instruction: "Fix failing lint on line 42",
    });
    expect(withNote.ok).toBe(true);
    if (withNote.ok) {
      expect(withNote.plan.commentBody).toBe(
        "/codex-fix\n\nFix failing lint on line 42"
      );
    }
  });

  it("allows codex_review only on PRs", () => {
    const onIssue = planWorkItemAction({
      action: "codex_review",
      kind: "ISSUE",
      state: "open",
      currentLabels: [],
    });
    expect(onIssue.ok).toBe(false);

    const onPr = planWorkItemAction({
      action: "codex_review",
      kind: "PR",
      state: "open",
      currentLabels: [],
    });
    expect(onPr.ok).toBe(true);
    if (onPr.ok) {
      expect(onPr.plan.commentBody).toBe("@codex review");
    }
  });

  it("plans dispatch_ready removing needs-human and round-limit while adding status:ready", () => {
    const res = planWorkItemAction({
      action: "dispatch_ready",
      kind: "ISSUE",
      state: "open",
      currentLabels: [
        "status:needs-human",
        "agent:round-limit",
        "agent:codex",
        "priority:p1",
      ],
      agent: "codex-astra",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.plan.labelsToRemove).toEqual([
      "status:needs-human",
      "agent:round-limit",
      "agent:codex",
    ]);
    expect(res.plan.labelsToAdd).toEqual(["status:ready", "agent:codex-astra"]);
    expect(res.plan.projectedColumn).toBe("READY");
    expect(res.plan.projectedLabels).toContain("status:ready");
    expect(res.plan.projectedLabels).not.toContain("status:needs-human");
    expect(res.plan.projectedLabels).not.toContain("agent:round-limit");
  });

  it("plans switch_agent replacing conflicting agent labels and posting handoff comment", () => {
    const res = planWorkItemAction({
      action: "switch_agent",
      kind: "ISSUE",
      state: "open",
      currentLabels: ["agent:codex", "status:ready"],
      agent: "claude",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.plan.labelsToRemove).toEqual(["agent:codex"]);
    expect(res.plan.labelsToAdd).toEqual(["agent:claude"]);
    expect(res.plan.commentBody).toContain("agent:claude");
    expect(res.plan.projectedLabels).toContain("agent:claude");
    expect(res.plan.projectedLabels).not.toContain("agent:codex");
  });

  it("plans escalate_human, close_item, reopen_item, and strictly gates squash_merge to open PRs", () => {
    const escalated = planWorkItemAction({
      action: "escalate_human",
      kind: "ISSUE",
      state: "open",
      currentLabels: ["status:in-progress"],
    });
    expect(escalated.ok && escalated.plan.projectedColumn).toBe("NEEDS_HUMAN");

    const mergeIssue = planWorkItemAction({
      action: "squash_merge",
      kind: "ISSUE",
      state: "open",
      currentLabels: [],
    });
    expect(mergeIssue.ok).toBe(false);

    const mergeClosedPr = planWorkItemAction({
      action: "squash_merge",
      kind: "PR",
      state: "closed",
      currentLabels: [],
    });
    expect(mergeClosedPr.ok).toBe(false);

    const mergeOpenPr = planWorkItemAction({
      action: "squash_merge",
      kind: "PR",
      state: "open",
      currentLabels: ["status:in-review"],
    });
    expect(mergeOpenPr.ok).toBe(true);
    if (mergeOpenPr.ok) {
      expect(mergeOpenPr.plan.performSquashMerge).toBe(true);
      expect(mergeOpenPr.plan.projectedColumn).toBe("DONE");
      expect(mergeOpenPr.plan.projectedMerged).toBe(true);
    }

    const closed = planWorkItemAction({
      action: "close_item",
      kind: "ISSUE",
      state: "open",
      currentLabels: ["status:ready"],
    });
    expect(closed.ok && closed.plan.projectedColumn).toBe("DONE");

    const reopened = planWorkItemAction({
      action: "reopen_item",
      kind: "ISSUE",
      state: "closed",
      currentLabels: ["status:ready"],
    });
    expect(reopened.ok && reopened.plan.projectedColumn).toBe("READY");
  });

  it("rejects non-allowlisted actions", () => {
    expect(
      planWorkItemAction({
        action: "delete_repo",
        kind: "ISSUE",
        state: "open",
        currentLabels: [],
      }).ok
    ).toBe(false);
  });
});

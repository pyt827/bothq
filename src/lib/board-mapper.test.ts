import { describe, expect, it } from "vitest";
import { mapWorkItemToBoard } from "@/lib/board-mapper";

describe("mapWorkItemToBoard", () => {
  it("routes open intel-report and traffic-report signals to SIGNAL_INBOX when no workflow status label is set", () => {
    const intel = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["type:intel-report", "priority:p1"],
    });
    expect(intel.column).toBe("SIGNAL_INBOX");
    expect(intel.signalType).toBe("intel-report");
    expect(intel.priority).toBe("p1");
    expect(intel.priorityRank).toBe(2);

    const traffic = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: [{ name: "type:traffic-report" }, { name: "priority:p0" }],
    });
    expect(traffic.column).toBe("SIGNAL_INBOX");
    expect(traffic.signalType).toBe("traffic-report");
    expect(traffic.priority).toBe("p0");
    expect(traffic.priorityRank).toBe(3);
  });

  it("promotes signals out of SIGNAL_INBOX when workflow status labels are present", () => {
    const promoted = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["type:intel-report", "status:ready", "agent:codex-astra"],
    });
    expect(promoted.column).toBe("READY");
    expect(promoted.signalType).toBe("intel-report");
    expect(promoted.assignedAgent).toBe("codex-astra");
  });

  it("maps NEEDS_HUMAN from status:needs-human or agent:round-limit with rework round extraction", () => {
    const needsHuman = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["status:needs-human", "status:in-progress", "codex-round:1"],
    });
    expect(needsHuman.column).toBe("NEEDS_HUMAN");
    expect(needsHuman.reworkRound).toBe(1);

    const roundLimit = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["agent:round-limit", "codex-round:2", "agent:codex"],
    });
    expect(roundLimit.column).toBe("NEEDS_HUMAN");
    expect(roundLimit.reworkRound).toBe(2);
    expect(roundLimit.assignedAgent).toBe("codex");
  });

  it("maps DONE for closed issues, merged PRs, and status:done", () => {
    expect(
      mapWorkItemToBoard({
        kind: "ISSUE",
        state: "closed",
        labels: ["status:in-progress"],
      }).column
    ).toBe("DONE");

    expect(
      mapWorkItemToBoard({
        kind: "PR",
        state: "closed",
        merged: true,
        labels: ["status:in-review"],
      }).column
    ).toBe("DONE");

    expect(
      mapWorkItemToBoard({
        kind: "ISSUE",
        state: "open",
        labels: ["status:done"],
      }).column
    ).toBe("DONE");
  });

  it("maps IN_PROGRESS, IN_REVIEW (label or open PR), READY, and TRIAGE accurately", () => {
    const inProgress = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["status:in-progress", "agent:claude", "priority:p2"],
    });
    expect(inProgress.column).toBe("IN_PROGRESS");
    expect(inProgress.assignedAgent).toBe("claude");
    expect(inProgress.priority).toBe("p2");

    const openPr = mapWorkItemToBoard({
      kind: "PR",
      state: "open",
      labels: ["agent:gemini"],
    });
    expect(openPr.column).toBe("IN_REVIEW");
    expect(openPr.assignedAgent).toBe("gemini");

    const labeledReview = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["status:in-review"],
    });
    expect(labeledReview.column).toBe("IN_REVIEW");

    const ready = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["status:ready"],
    });
    expect(ready.column).toBe("READY");

    const triage = mapWorkItemToBoard({
      kind: "ISSUE",
      state: "open",
      labels: ["type:bug"],
    });
    expect(triage.column).toBe("TRIAGE");
    expect(triage.reworkRound).toBe(0);
    expect(triage.priority).toBeNull();
    expect(triage.assignedAgent).toBeNull();
    expect(triage.signalType).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { buildStructuredTaskPayload } from "@/lib/task-composer";

describe("buildStructuredTaskPayload", () => {
  it("builds structured Markdown and standard labels when dispatching immediately", () => {
    const result = buildStructuredTaskPayload({
      title: "Implement live drawer polling",
      description: "Poll thread updates every 15 seconds while the drawer is open.",
      targetFiles: "src/components/work-item-drawer.tsx\nsrc/app/api/work-items/[id]/route.ts",
      agent: "codex-astra",
      priority: "p0",
      dispatchImmediately: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.payload.title).toBe("Implement live drawer polling");
    expect(result.payload.labels).toEqual([
      "type:agent-task",
      "agent:codex-astra",
      "priority:p0",
      "status:ready",
    ]);
    expect(result.payload.body).toContain("## Objective & Context");
    expect(result.payload.body).toContain("## Scope & Target Files");
    expect(result.payload.body).toContain("- `src/components/work-item-drawer.tsx`");
    expect(result.payload.body).toContain("## Acceptance Criteria");
  });

  it("supports unassigned agent, deferred dispatch, and source signal reference", () => {
    const result = buildStructuredTaskPayload({
      title: "[Signal #18] Traffic anomaly",
      description: "Investigate sudden latency spike.",
      agent: "unassigned",
      priority: "p2",
      dispatchImmediately: false,
      sourceSignal: {
        githubNumber: 18,
        title: "Traffic anomaly",
        htmlUrl: "https://github.com/org/repo/issues/18",
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.payload.labels).toEqual(["type:agent-task", "priority:p2"]);
    expect(result.payload.body).toContain("Promoted from #18");
    expect(result.payload.body).toContain(
      "https://github.com/org/repo/issues/18"
    );
  });

  it("rejects empty title, empty description, invalid agent, or invalid priority", () => {
    expect(
      buildStructuredTaskPayload({ title: "  ", description: "desc" }).ok
    ).toBe(false);
    expect(
      buildStructuredTaskPayload({ title: "valid", description: "" }).ok
    ).toBe(false);
    expect(
      buildStructuredTaskPayload({
        title: "valid",
        description: "desc",
        agent: "unknown-bot",
      }).ok
    ).toBe(false);
    expect(
      buildStructuredTaskPayload({
        title: "valid",
        description: "desc",
        priority: "p9",
      }).ok
    ).toBe(false);
  });
});

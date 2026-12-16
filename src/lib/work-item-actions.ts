import type { WorkItemKind } from "@prisma/client";
import { mapWorkItemToBoard, normalizeLabelNames } from "@/lib/board-mapper";

export const WORK_ITEM_ACTION_TYPES = [
  "codex_fix",
  "codex_review",
  "dispatch_ready",
  "switch_agent",
  "escalate_human",
  "squash_merge",
  "close_item",
  "reopen_item",
] as const;

export type WorkItemActionType = (typeof WORK_ITEM_ACTION_TYPES)[number];

export const ASSIGNABLE_AGENTS = [
  "codex-astra",
  "codex",
  "claude",
  "gemini",
] as const;

export type AssignableAgent = (typeof ASSIGNABLE_AGENTS)[number];

export const AGENT_LABEL_BY_KEY: Record<AssignableAgent, string> = {
  "codex-astra": "agent:codex-astra",
  codex: "agent:codex",
  claude: "agent:claude",
  gemini: "agent:gemini",
};

const ALL_AGENT_LABELS = Object.values(AGENT_LABEL_BY_KEY);
const MAX_INSTRUCTION_LENGTH = 2000;

export function isWorkItemActionType(
  value: unknown
): value is WorkItemActionType {
  return (
    typeof value === "string" &&
    (WORK_ITEM_ACTION_TYPES as readonly string[]).includes(value)
  );
}

export function isAssignableAgent(value: unknown): value is AssignableAgent {
  return (
    typeof value === "string" &&
    (ASSIGNABLE_AGENTS as readonly string[]).includes(value)
  );
}

export interface PlanWorkItemActionInput {
  action: unknown;
  kind: WorkItemKind;
  state: string;
  currentLabels: ReadonlyArray<string | { name?: string | null }>;
  agent?: unknown;
  instruction?: unknown;
}

export interface WorkItemActionPlan {
  action: WorkItemActionType;
  labelsToAdd: string[];
  labelsToRemove: string[];
  commentBody: string | null;
  nextState: "open" | "closed" | null;
  performSquashMerge: boolean;
  projectedLabels: string[];
  projectedState: string;
  projectedMerged: boolean;
  projectedColumn: ReturnType<typeof mapWorkItemToBoard>["column"];
}

export type PlanWorkItemActionResult =
  | { ok: true; plan: WorkItemActionPlan }
  | { ok: false; error: string };

function normalizeInstruction(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, MAX_INSTRUCTION_LENGTH);
}

function applyLabelTransition(
  currentLabels: string[],
  labelsToRemove: string[],
  labelsToAdd: string[]
): string[] {
  const removeSet = new Set(labelsToRemove.map((l) => l.toLowerCase()));
  const retained = currentLabels.filter(
    (label) => !removeSet.has(label.toLowerCase())
  );
  const existingSet = new Set(retained.map((l) => l.toLowerCase()));
  for (const label of labelsToAdd) {
    if (!existingSet.has(label.toLowerCase())) {
      existingSet.add(label.toLowerCase());
      retained.push(label);
    }
  }
  return retained;
}

export function planWorkItemAction(
  input: PlanWorkItemActionInput
): PlanWorkItemActionResult {
  if (!isWorkItemActionType(input.action)) {
    return { ok: false, error: "Unsupported action type." };
  }

  const action = input.action;
  const currentLabels = normalizeLabelNames(input.currentLabels);
  const currentLowerSet = new Set(currentLabels.map((l) => l.toLowerCase()));
  const instruction = normalizeInstruction(input.instruction);
  const isOpen = input.state.trim().toLowerCase() === "open";

  let labelsToAdd: string[] = [];
  let labelsToRemove: string[] = [];
  let commentBody: string | null = null;
  let nextState: "open" | "closed" | null = null;
  let performSquashMerge = false;
  let projectedMerged = false;

  switch (action) {
    case "codex_fix": {
      commentBody = instruction ? `/codex-fix\n\n${instruction}` : "/codex-fix";
      break;
    }

    case "codex_review": {
      if (input.kind !== "PR") {
        return {
          ok: false,
          error: "@codex review is only supported on Pull Requests.",
        };
      }
      commentBody = instruction
        ? `@codex review\n\n${instruction}`
        : "@codex review";
      break;
    }

    case "dispatch_ready": {
      labelsToRemove = ["status:needs-human", "agent:round-limit"].filter(
        (label) => currentLowerSet.has(label)
      );
      labelsToAdd = ["status:ready"];

      if (input.agent !== undefined && input.agent !== null && input.agent !== "") {
        if (!isAssignableAgent(input.agent)) {
          return { ok: false, error: "Invalid agent selection." };
        }
        const targetLabel = AGENT_LABEL_BY_KEY[input.agent];
        for (const existingAgentLabel of ALL_AGENT_LABELS) {
          if (
            existingAgentLabel !== targetLabel &&
            currentLowerSet.has(existingAgentLabel)
          ) {
            labelsToRemove.push(existingAgentLabel);
          }
        }
        labelsToAdd.push(targetLabel);
      }

      if (instruction) {
        commentBody = `Re-dispatched to \`status:ready\` via BotHQ Control Plane:\n\n${instruction}`;
      }
      break;
    }

    case "switch_agent": {
      if (!isAssignableAgent(input.agent)) {
        return {
          ok: false,
          error:
            "switch_agent requires a valid agent (codex-astra, codex, claude, or gemini).",
        };
      }
      const targetLabel = AGENT_LABEL_BY_KEY[input.agent];
      labelsToRemove = ALL_AGENT_LABELS.filter(
        (label) => label !== targetLabel && currentLowerSet.has(label)
      );
      labelsToAdd = [targetLabel];
      commentBody = instruction
        ? `Handed off to \`${targetLabel}\` via BotHQ Control Plane.\n\n${instruction}`
        : `Handed off to \`${targetLabel}\` via BotHQ Control Plane.`;
      break;
    }

    case "escalate_human": {
      labelsToAdd = ["status:needs-human"];
      if (instruction) {
        commentBody = `Escalated to \`status:needs-human\` via BotHQ Control Plane:\n\n${instruction}`;
      }
      break;
    }

    case "squash_merge": {
      if (input.kind !== "PR") {
        return {
          ok: false,
          error: "Squash merge is only allowed on Pull Requests.",
        };
      }
      if (!isOpen) {
        return {
          ok: false,
          error: "Only open Pull Requests can be squash-merged.",
        };
      }
      performSquashMerge = true;
      nextState = "closed";
      projectedMerged = true;
      break;
    }

    case "close_item": {
      nextState = "closed";
      break;
    }

    case "reopen_item": {
      nextState = "open";
      break;
    }
  }

  const projectedLabels = applyLabelTransition(
    currentLabels,
    labelsToRemove,
    labelsToAdd
  );
  const projectedState = nextState ?? input.state;
  const mapped = mapWorkItemToBoard({
    kind: input.kind,
    state: projectedState,
    merged: projectedMerged,
    labels: projectedLabels,
  });

  return {
    ok: true,
    plan: {
      action,
      labelsToAdd,
      labelsToRemove,
      commentBody,
      nextState,
      performSquashMerge,
      projectedLabels,
      projectedState,
      projectedMerged,
      projectedColumn: mapped.column,
    },
  };
}

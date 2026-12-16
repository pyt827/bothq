import type { BoardColumn, WorkItemKind } from "@prisma/client";

export type SignalType = "intel-report" | "traffic-report" | null;
export type PriorityLabel = "p0" | "p1" | "p2" | null;
export type AssignedAgent =
  | "codex-astra"
  | "codex"
  | "claude"
  | "gemini"
  | null;

export interface BoardMapperInput {
  kind: WorkItemKind;
  state: string;
  merged?: boolean;
  labels: ReadonlyArray<string | { name?: string | null }>;
}

export interface BoardMappingResult {
  column: BoardColumn;
  assignedAgent: AssignedAgent;
  signalType: SignalType;
  priority: PriorityLabel;
  priorityRank: number;
  reworkRound: number;
  normalizedLabels: string[];
}

const SIGNAL_EXIT_STATUSES = [
  "status:ready",
  "status:in-progress",
  "status:in-review",
  "status:done",
  "status:needs-human",
  "agent:round-limit",
] as const;

export function normalizeLabelNames(
  labels: ReadonlyArray<string | { name?: string | null }>
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const label of labels) {
    const raw = typeof label === "string" ? label : label?.name;
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(trimmed);
    }
  }
  return result;
}

export function extractSignalType(labelSet: ReadonlySet<string>): SignalType {
  if (labelSet.has("type:intel-report")) return "intel-report";
  if (labelSet.has("type:traffic-report")) return "traffic-report";
  return null;
}

export function extractAssignedAgent(
  labelSet: ReadonlySet<string>
): AssignedAgent {
  if (labelSet.has("agent:codex-astra")) return "codex-astra";
  if (labelSet.has("agent:codex")) return "codex";
  if (labelSet.has("agent:claude")) return "claude";
  if (labelSet.has("agent:gemini")) return "gemini";
  return null;
}

export function extractPriority(labelSet: ReadonlySet<string>): PriorityLabel {
  if (labelSet.has("priority:p0") || labelSet.has("p0")) return "p0";
  if (labelSet.has("priority:p1") || labelSet.has("p1")) return "p1";
  if (labelSet.has("priority:p2") || labelSet.has("p2")) return "p2";
  return null;
}

export function priorityToRank(priority: PriorityLabel): number {
  if (priority === "p0") return 3;
  if (priority === "p1") return 2;
  if (priority === "p2") return 1;
  return 0;
}

export function rankToPriority(rank: number): PriorityLabel {
  if (rank >= 3) return "p0";
  if (rank === 2) return "p1";
  if (rank === 1) return "p2";
  return null;
}

export function extractReworkRound(labelSet: ReadonlySet<string>): number {
  if (labelSet.has("codex-round:2")) return 2;
  if (labelSet.has("codex-round:1")) return 1;
  return 0;
}

export function mapWorkItemToBoard(
  input: BoardMapperInput
): BoardMappingResult {
  const normalizedLabels = normalizeLabelNames(input.labels);
  const labelSet = new Set(normalizedLabels.map((l) => l.toLowerCase()));

  const signalType = extractSignalType(labelSet);
  const assignedAgent = extractAssignedAgent(labelSet);
  const priority = extractPriority(labelSet);
  const priorityRank = priorityToRank(priority);
  const reworkRound = extractReworkRound(labelSet);

  const isOpen =
    input.state.trim().toLowerCase() === "open" && input.merged !== true;

  let column: BoardColumn;

  if (!isOpen) {
    column = "DONE";
  } else if (
    signalType !== null &&
    !SIGNAL_EXIT_STATUSES.some((statusLabel) => labelSet.has(statusLabel))
  ) {
    column = "SIGNAL_INBOX";
  } else if (
    labelSet.has("status:needs-human") ||
    labelSet.has("agent:round-limit")
  ) {
    column = "NEEDS_HUMAN";
  } else if (labelSet.has("status:done")) {
    column = "DONE";
  } else if (labelSet.has("status:in-progress")) {
    column = "IN_PROGRESS";
  } else if (labelSet.has("status:in-review") || input.kind === "PR") {
    column = "IN_REVIEW";
  } else if (labelSet.has("status:ready")) {
    column = "READY";
  } else {
    column = "TRIAGE";
  }

  return {
    column,
    assignedAgent,
    signalType,
    priority,
    priorityRank,
    reworkRound,
    normalizedLabels,
  };
}

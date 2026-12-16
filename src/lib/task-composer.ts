import {
  AGENT_LABEL_BY_KEY,
  type AssignableAgent,
  isAssignableAgent,
} from "@/lib/work-item-actions";

export type TaskPriority = "p0" | "p1" | "p2";
export type TaskAgentChoice = AssignableAgent | "unassigned";

export interface SourceSignalContext {
  githubNumber: number;
  title: string;
  htmlUrl: string;
}

export interface TaskComposerInput {
  title: unknown;
  description: unknown;
  targetFiles?: unknown;
  acceptanceCriteria?: unknown;
  agent?: unknown;
  priority?: unknown;
  dispatchImmediately?: unknown;
  sourceSignal?: SourceSignalContext | null;
}

export interface StructuredTaskPayload {
  title: string;
  body: string;
  labels: string[];
  agent: TaskAgentChoice;
  priority: TaskPriority;
  dispatchImmediately: boolean;
}

export type BuildTaskPayloadResult =
  | { ok: true; payload: StructuredTaskPayload }
  | { ok: false; error: string };

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 8000;
const MAX_TARGET_FILES_LENGTH = 2000;
const VALID_PRIORITIES = new Set<TaskPriority>(["p0", "p1", "p2"]);

export function buildStructuredTaskPayload(
  input: TaskComposerInput
): BuildTaskPayloadResult {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title) {
    return { ok: false, error: "Task title is required." };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return {
      ok: false,
      error: `Task title cannot exceed ${MAX_TITLE_LENGTH} characters.`,
    };
  }

  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  if (!description) {
    return { ok: false, error: "Task description / requirements are required." };
  }
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      error: `Task description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
    };
  }

  let agent: TaskAgentChoice = "unassigned";
  if (
    input.agent !== undefined &&
    input.agent !== null &&
    input.agent !== "" &&
    input.agent !== "unassigned"
  ) {
    if (!isAssignableAgent(input.agent)) {
      return { ok: false, error: "Invalid agent selection." };
    }
    agent = input.agent;
  }

  const rawPriority =
    typeof input.priority === "string"
      ? input.priority.trim().toLowerCase()
      : "p1";
  if (!VALID_PRIORITIES.has(rawPriority as TaskPriority)) {
    return { ok: false, error: "Priority must be p0, p1, or p2." };
  }
  const priority = rawPriority as TaskPriority;

  const dispatchImmediately =
    typeof input.dispatchImmediately === "boolean"
      ? input.dispatchImmediately
      : true;

  const targetFiles =
    typeof input.targetFiles === "string"
      ? input.targetFiles.trim().slice(0, MAX_TARGET_FILES_LENGTH)
      : "";

  const acceptanceCriteria =
    typeof input.acceptanceCriteria === "string"
      ? input.acceptanceCriteria.trim().slice(0, 2000)
      : "";

  const sections: string[] = [];
  sections.push(`## Objective & Context\n\n${description}`);

  if (targetFiles) {
    const formattedFiles = targetFiles
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => (line.startsWith("-") ? line : `- \`${line}\``))
      .join("\n");
    sections.push(`## Scope & Target Files\n\n${formattedFiles}`);
  }

  const criteriaBody = acceptanceCriteria
    ? acceptanceCriteria
    : [
        "- [ ] Implementation satisfies the objective and scope above",
        "- [ ] Automated checks / unit tests pass with zero regressions",
        "- [ ] Pull Request opened cleanly against default branch",
      ].join("\n");
  sections.push(`## Acceptance Criteria\n\n${criteriaBody}`);

  if (input.sourceSignal) {
    sections.push(
      `## Source Signal\n\n- Promoted from #${input.sourceSignal.githubNumber}: [${input.sourceSignal.title}](${input.sourceSignal.htmlUrl})`
    );
  }

  sections.push("_Dispatched via BotHQ Control Plane._");

  const labels: string[] = ["type:agent-task"];
  if (agent !== "unassigned") {
    labels.push(AGENT_LABEL_BY_KEY[agent]);
  }
  labels.push(`priority:${priority}`);
  if (dispatchImmediately) {
    labels.push("status:ready");
  }

  return {
    ok: true,
    payload: {
      title,
      body: sections.join("\n\n"),
      labels,
      agent,
      priority,
      dispatchImmediately,
    },
  };
}

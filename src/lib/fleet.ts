export const FLEET_VARIABLE_NAMES = [
  "CODEX_ASTRA_MODEL",
  "CODEX_MODEL",
  "CLAUDE_MODEL",
  "GEMINI_MODEL",
] as const;

export type FleetVariableName = (typeof FLEET_VARIABLE_NAMES)[number];

export const SAFE_MODEL_ID_REGEX = /^[a-zA-Z0-9._:/-]{2,80}$/;

export interface FleetModelPreset {
  id: string;
  label: string;
  provider: string;
  variableName: FleetVariableName;
  recommended?: boolean;
  description: string;
}

export const FLEET_MODEL_PRESETS: readonly FleetModelPreset[] = [
  {
    id: "gpt-6.3-astra",
    label: "gpt-6.3-astra",
    provider: "OpenAI",
    variableName: "CODEX_ASTRA_MODEL",
    recommended: true,
    description: "Latest recommended autonomous coding & review flagship",
  },
  {
    id: "gpt-6.2-astra",
    label: "gpt-6.2-astra",
    provider: "OpenAI",
    variableName: "CODEX_ASTRA_MODEL",
    description: "Previous stable Astra release for controlled rollouts",
  },
  {
    id: "gpt-6.2-sol",
    label: "gpt-6.2-sol",
    provider: "OpenAI",
    variableName: "CODEX_MODEL",
    description: "Fast balanced Codex model for standard repo tasks",
  },
  {
    id: "claude-sonnet-4-6",
    label: "claude-sonnet-4-6",
    provider: "Anthropic",
    variableName: "CLAUDE_MODEL",
    description: "Claude Sonnet 4.6 for deep reasoning and code reviews",
  },
  {
    id: "gemini-4-neon",
    label: "gemini-4-neon",
    provider: "Google",
    variableName: "GEMINI_MODEL",
    description: "Gemini 4 Neon for large-context multi-file synthesis",
  },
] as const;

export function isAllowedFleetVariable(
  name: unknown
): name is FleetVariableName {
  return (
    typeof name === "string" &&
    (FLEET_VARIABLE_NAMES as readonly string[]).includes(name.trim())
  );
}

export function isValidModelId(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return SAFE_MODEL_ID_REGEX.test(trimmed);
}

export interface ValidatedFleetUpgradeInput {
  repoIds: string[];
  variableName: FleetVariableName;
  modelValue: string;
}

export type FleetUpgradeValidationResult =
  | { ok: true; data: ValidatedFleetUpgradeInput }
  | { ok: false; error: string };

export function validateFleetUpgradeInput(input: {
  repoIds?: unknown;
  variableName?: unknown;
  modelValue?: unknown;
}): FleetUpgradeValidationResult {
  if (!isAllowedFleetVariable(input.variableName)) {
    return {
      ok: false,
      error: `Variable name must be one of: ${FLEET_VARIABLE_NAMES.join(", ")}.`,
    };
  }

  if (typeof input.modelValue !== "string" || !isValidModelId(input.modelValue)) {
    return {
      ok: false,
      error:
        "Model ID must be 2-80 characters using only letters, digits, and . _ : / -",
    };
  }

  if (!Array.isArray(input.repoIds)) {
    return { ok: false, error: "Select at least one repository to upgrade." };
  }

  const dedupedRepoIds = Array.from(
    new Set(
      input.repoIds
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean)
    )
  );

  if (dedupedRepoIds.length === 0) {
    return { ok: false, error: "Select at least one repository to upgrade." };
  }

  return {
    ok: true,
    data: {
      repoIds: dedupedRepoIds,
      variableName: input.variableName.trim() as FleetVariableName,
      modelValue: input.modelValue.trim(),
    },
  };
}

export function pickFleetVariables(
  rawVariables: ReadonlyArray<{ name: string; value: string }>
): Partial<Record<FleetVariableName, string>> {
  const allowed = new Set<string>(FLEET_VARIABLE_NAMES);
  const mapped: Partial<Record<FleetVariableName, string>> = {};
  for (const v of rawVariables) {
    if (allowed.has(v.name)) {
      mapped[v.name as FleetVariableName] = v.value;
    }
  }
  return mapped;
}

import { describe, expect, it } from "vitest";
import {
  FLEET_MODEL_PRESETS,
  FLEET_VARIABLE_NAMES,
  isAllowedFleetVariable,
  isValidModelId,
  pickFleetVariables,
  validateFleetUpgradeInput,
} from "@/lib/fleet";

describe("fleet model upgrade validation", () => {
  it("exposes the 4 allowlisted Actions variables and built-in recommended presets", () => {
    expect(FLEET_VARIABLE_NAMES).toEqual([
      "CODEX_ASTRA_MODEL",
      "CODEX_MODEL",
      "CLAUDE_MODEL",
      "GEMINI_MODEL",
    ]);

    const astra63 = FLEET_MODEL_PRESETS.find((p) => p.id === "gpt-6.3-astra");
    expect(astra63).toBeDefined();
    expect(astra63?.recommended).toBe(true);
    expect(FLEET_MODEL_PRESETS.map((p) => p.id)).toEqual(
      expect.arrayContaining([
        "gpt-6.3-astra",
        "gpt-6.2-astra",
        "gpt-6.2-sol",
        "claude-sonnet-4-6",
        "gemini-4-neon",
      ])
    );
  });

  it("strictly allowlists variable names and rejects secrets or arbitrary env names", () => {
    expect(isAllowedFleetVariable("CODEX_ASTRA_MODEL")).toBe(true);
    expect(isAllowedFleetVariable("CLAUDE_MODEL")).toBe(true);
    expect(isAllowedFleetVariable("OPENAI_API_KEY")).toBe(false);
    expect(isAllowedFleetVariable("GITHUB_TOKEN")).toBe(false);
    expect(isAllowedFleetVariable("")).toBe(false);
  });

  it("validates model IDs against the safe regex", () => {
    expect(isValidModelId("gpt-6.3-astra")).toBe(true);
    expect(isValidModelId("anthropic/claude-sonnet-4-6:2026")).toBe(true);
    expect(isValidModelId("a")).toBe(false);
    expect(isValidModelId("gpt 6.3 astra")).toBe(false);
    expect(isValidModelId("gpt-6.3;rm -rf /")).toBe(false);
    expect(isValidModelId("x".repeat(81))).toBe(false);
  });

  it("validates and deduplicates fleet upgrade payloads", () => {
    const valid = validateFleetUpgradeInput({
      repoIds: ["repo_1", "repo_2", "repo_1"],
      variableName: "CODEX_ASTRA_MODEL",
      modelValue: "gpt-6.3-astra",
    });
    expect(valid).toEqual({
      ok: true,
      data: {
        repoIds: ["repo_1", "repo_2"],
        variableName: "CODEX_ASTRA_MODEL",
        modelValue: "gpt-6.3-astra",
      },
    });

    expect(
      validateFleetUpgradeInput({
        repoIds: [],
        variableName: "CODEX_ASTRA_MODEL",
        modelValue: "gpt-6.3-astra",
      }).ok
    ).toBe(false);
  });

  it("filters Actions variables to only allowlisted model keys", () => {
    const picked = pickFleetVariables([
      { name: "CODEX_ASTRA_MODEL", value: "gpt-6.3-astra" },
      { name: "UNRELATED_VAR", value: "ignored" },
      { name: "GEMINI_MODEL", value: "gemini-4-neon" },
    ]);
    expect(picked).toEqual({
      CODEX_ASTRA_MODEL: "gpt-6.3-astra",
      GEMINI_MODEL: "gemini-4-neon",
    });
  });
});

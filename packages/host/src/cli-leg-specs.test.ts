import { describe, expect, it } from "vitest";
import {
  antigravityModelValue,
  antigravitySpec,
  cliConfigFor,
  cursorModelId,
  cursorSpec,
  grokSpec,
} from "./cli-leg-specs.js";

describe("Cursor leg spec", () => {
  it("starts the agent's ACP server and signs in with Cursor's login method", () => {
    const spec = cursorSpec("C:/cursor/agent.cmd");
    expect(spec.args).toEqual(["acp"]);
    expect(spec.authMethodId).toBe("cursor_login");
  });

  it("uses agent mode for Turbo and Auto, and read-only Ask mode for Ask and Ultra safe", () => {
    const spec = cursorSpec("agent");
    expect(spec.modeFor("turbo")).toBe("agent");
    expect(spec.modeFor("auto")).toBe("agent");
    expect(spec.modeFor("ask")).toBe("ask");
    expect(spec.modeFor("ultra")).toBe("ask");
  });

  it("says Ask and Ultra safe refuse edits and commands on Cursor, and nothing else", () => {
    const spec = cursorSpec("agent");
    expect(spec.limits.ask).toMatch(/Ask mode: reads run\. Edits and commands are refused/);
    expect(spec.limits.ultra).toMatch(/Same as Ask on Cursor/);
    expect(spec.limits.turbo).toBeUndefined();
  });
});

describe("Antigravity leg spec", () => {
  it("starts over ACP without a login step, and uses plan mode for Ask and Ultra safe", () => {
    const spec = antigravitySpec("agy");
    expect(spec.args).toEqual(["acp"]);
    expect(spec.authMethodId).toBeNull();
    expect(spec.modeFor("turbo")).toBe("default");
    expect(spec.modeFor("auto")).toBe("default");
    expect(spec.modeFor("ask")).toBe("plan");
    expect(spec.modeFor("ultra")).toBe("plan");
  });

  it("says Plan mode refuses edits on Ask and Ultra safe", () => {
    const spec = antigravitySpec("agy");
    expect(spec.limits.ask).toMatch(/Plan mode: reads run and edits are refused/);
    expect(spec.limits.ultra).toMatch(/Same as Ask on Antigravity/);
  });

  it("maps picker labels to Antigravity model values", () => {
    expect(antigravityModelValue("Claude Opus 5.5")).toBe("claude-opus-5-5");
    expect(antigravityModelValue("Gemini 4 Neon")).toBe("gemini-4-neon");
    expect(antigravityModelValue("Unknown Model")).toBeNull();
    expect(antigravityModelValue(undefined)).toBeNull();
  });
});

describe("Grok leg spec", () => {
  it("starts the stdio agent and keeps the agent's default mode", () => {
    const spec = grokSpec("grok");
    expect(spec.args).toEqual(["agent", "stdio"]);
    for (const level of ["turbo", "auto", "ask", "ultra"] as const) {
      expect(spec.modeFor(level)).toBeNull();
    }
  });
});

describe("cursorModelId", () => {
  const available = [
    "default[]",
    "grok-4.7[context=256k,reasoning_effort=high,fast=true]",
    "grok-4.7[context=256k,reasoning_effort=low,fast=true]",
    "claude-opus-5-5[context=300k,effort=medium,fast=false]",
  ];

  it("picks the variant with the requested effort", () => {
    expect(cursorModelId("grok-4.7", "low", available)).toBe(
      "grok-4.7[context=256k,reasoning_effort=low,fast=true]",
    );
  });

  it("falls back to the first variant when the effort is not offered", () => {
    expect(cursorModelId("grok-4.7", "xhigh", available)).toBe(
      "grok-4.7[context=256k,reasoning_effort=high,fast=true]",
    );
  });

  it("matches the effort key used by Claude models too", () => {
    expect(cursorModelId("claude-opus-5-5", "medium", available)).toBe(
      "claude-opus-5-5[context=300k,effort=medium,fast=false]",
    );
  });

  it("returns null when the account does not offer the model", () => {
    expect(cursorModelId("gpt-9", "high", available)).toBeNull();
  });
});

describe("cliConfigFor", () => {
  const session = {
    models: {
      availableModels: [
        { modelId: "default[]" },
        { modelId: "grok-4.7[context=256k,reasoning_effort=low,fast=true]" },
        { modelId: "grok-4.7[context=256k,reasoning_effort=high,fast=true]" },
      ],
    },
  };

  it("chooses the Cursor model variant for the pick's effort", () => {
    expect(cliConfigFor("cursor", { pickerLabel: "Grok 4.7", effort: "low" })(session)).toEqual([
      { configId: "model", value: "grok-4.7[context=256k,reasoning_effort=low,fast=true]" },
    ]);
  });

  it("sets the Antigravity model and thinking level", () => {
    expect(
      cliConfigFor("antigravity", { pickerLabel: "Claude Opus 5.5", effort: "high" })({}),
    ).toEqual([
      { configId: "model", value: "claude-opus-5-5" },
      { configId: "thought_level", value: "high" },
    ]);
  });

  it("sets the Grok model and reasoning level its session offers", () => {
    const grokSession = {
      configOptions: [
        {
          id: "model",
          options: [{ value: "grok-4.7" }, { value: "grok-4.6" }],
        },
        {
          id: "reasoning_effort",
          options: [{ value: "low" }, { value: "high" }],
        },
      ],
    };
    expect(cliConfigFor("grok", { pickerLabel: "Grok 4.7", effort: "low" })(grokSession)).toEqual([
      { configId: "model", value: "grok-4.7" },
      { configId: "reasoning_effort", value: "low" },
    ]);
    expect(cliConfigFor("grok", { pickerLabel: "Grok 4.7", effort: "xhigh" })(grokSession)).toEqual(
      [{ configId: "model", value: "grok-4.7" }],
    );
  });

  it("sets nothing for a model the leg does not list", () => {
    expect(cliConfigFor("cursor", { pickerLabel: "Unknown", effort: "high" })(session)).toEqual([]);
    expect(cliConfigFor("grok", { pickerLabel: "Grok 4.7" })(session)).toEqual([]);
  });
});

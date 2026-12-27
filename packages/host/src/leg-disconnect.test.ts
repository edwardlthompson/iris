import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCliLegReadiness, resolveCliSpec } from "./cli-leg-registry.js";
import type { CliStatusReply, CliToolStatus } from "./cli-setup.js";
import {
  DISCONNECTABLE_LEGS,
  disconnectedLegs,
  gateLegModels,
  isDisconnectableLeg,
  isLegDisconnected,
  setLegDisconnected,
  withDisconnectedLegs,
} from "./leg-disconnect.js";

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-leg-disconnect-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

function tool(over: Partial<CliToolStatus> & { id: CliToolStatus["id"] }): CliToolStatus {
  return { installed: true, path: `C:/tools/${over.id}.cmd`, version: "1", warning: null, ...over };
}

function reply(tools: CliToolStatus[]): CliStatusReply {
  return { type: "cli_status_result", platform: "win32", checkedAt: 0, catalog: [], tools };
}

describe("disconnecting a command-line leg", () => {
  it("starts with every leg connected", () => {
    expect(disconnectedLegs()).toEqual([]);
  });

  it("keeps a disconnected leg across reads", () => {
    expect(setLegDisconnected("grok", true)).toEqual(["grok"]);
    expect(disconnectedLegs()).toEqual(["grok"]);
    expect(isLegDisconnected("grok")).toBe(true);
    expect(isLegDisconnected("cursor")).toBe(false);
  });

  it("keeps one entry however often a leg is disconnected", () => {
    setLegDisconnected("grok", true);
    expect(setLegDisconnected("grok", true)).toEqual(["grok"]);
  });

  it("connects a leg again when asked", () => {
    setLegDisconnected("grok", true);
    expect(setLegDisconnected("grok", false)).toEqual([]);
    expect(isLegDisconnected("grok")).toBe(false);
  });

  it("lists legs in the catalog's order", () => {
    setLegDisconnected("pi", true);
    setLegDisconnected("cursor", true);
    expect(disconnectedLegs()).toEqual(["cursor", "pi"]);
  });

  it("ignores names it does not know, and a file that is not a list", () => {
    const file = join(home, "legs-disconnected.json");
    writeFileSync(file, JSON.stringify(["grok", "ghost", "nope", 4]));
    expect(disconnectedLegs()).toEqual(["grok"]);
    writeFileSync(file, JSON.stringify({ grok: true }));
    expect(disconnectedLegs()).toEqual([]);
  });

  it("offers disconnect on every leg in the Legs list, in the catalog's order", () => {
    expect(DISCONNECTABLE_LEGS).toEqual([
      "venice",
      "cursor",
      "claude",
      "antigravity",
      "grok",
      "codex",
      "muse",
      "opencode",
      "aider",
      "cline",
      "kiro",
      "fx",
      "copilot",
      "pi",
      "llamacpp",
      "ollama",
      "comfyui",
      "audio",
    ]);
    for (const leg of [
      "grok",
      "venice",
      "claude",
      "llamacpp",
      "ollama",
      "comfyui",
      "audio",
      "aider",
      "cline",
      "opencode",
    ]) {
      expect(isDisconnectableLeg(leg)).toBe(true);
    }
    expect(isDisconnectableLeg("ghost")).toBe(false);
  });

  it("stops a disconnected leg's models from being offered, and offers them again once connected", () => {
    expect(gateLegModels("ollama", ["qwen3.5:27b"])).toEqual(["qwen3.5:27b"]);
    setLegDisconnected("ollama", true);
    expect(gateLegModels("ollama", ["qwen3.5:27b"])).toEqual([]);
    setLegDisconnected("ollama", false);
    expect(gateLegModels("ollama", ["qwen3.5:27b"])).toEqual(["qwen3.5:27b"]);
  });
});

describe("the legs status with disconnected legs", () => {
  const grok = {
    id: "grok",
    label: "Grok Build",
    setup: "Install Grok Build and sign in.",
    connected: true,
    enabled: true,
    available: true,
    quotaOk: true,
    rank: 35,
    model: "Grok 4.7",
    authLost: false,
    disabledReason: undefined as string | undefined,
  };
  const venice = {
    id: "venice",
    label: "Venice (LiteLLM + OpenCode)",
    setup: "Paste VENICE_API_KEY in Setup.",
    connected: true,
    enabled: true,
    available: true,
    quotaOk: true,
    rank: 40,
    model: "Venice Pool (LiteLLM)",
    authLost: false,
    disabledReason: undefined as string | undefined,
  };

  it("reads a disconnected command-line leg as not connected and not routable", () => {
    const [out] = withDisconnectedLegs([grok], ["grok"]);
    expect(out).toMatchObject({
      connected: false,
      enabled: false,
      available: false,
      quotaOk: false,
      rank: 0,
      model: null,
      disconnected: true,
      disconnectable: true,
      disabledReason: "disconnected",
    });
    expect(out?.setup).toMatch(/Disconnected in Iris/);
  });

  it("leaves the other legs as they are", () => {
    const [g, v] = withDisconnectedLegs([grok, venice], []);
    expect(g).toMatchObject({ connected: true, disconnectable: true });
    expect(g).not.toHaveProperty("disconnected");
    expect(v).toMatchObject({ connected: true, enabled: true, rank: 40, disconnectable: true });
    expect(v).not.toHaveProperty("disconnected");
  });
});

describe("the readiness gate for a disconnected leg", () => {
  it("refuses a leg that is installed and signed in, so no run or fallback uses it", async () => {
    const ready = createCliLegReadiness({
      status: async () => reply([tool({ id: "grok" }), tool({ id: "cursor" })]),
      signedIn: async () => true,
      disconnected: (leg) => leg === "grok",
    });
    expect(await ready("grok")).toMatchObject({
      ready: false,
      reason: expect.stringMatching(/disconnected in Iris/),
    });
    expect(await resolveCliSpec("grok", ready)).toBeNull();
    expect(await ready("cursor")).toMatchObject({ ready: true });
  });
});

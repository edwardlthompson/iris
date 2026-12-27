import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLegDisconnected } from "./leg-disconnect.js";

vi.mock("./cli-leg-prompt.js", () => ({ runCliPrompt: vi.fn() }));
vi.mock("./cli-leg-registry.js", () => ({ resolveCliSpec: vi.fn() }));
vi.mock("./cli-leg-shared.js", () => ({ cliLegReadiness: {} }));
vi.mock("@iris/adapter-claude", () => ({
  createCliClaudeRuntime: () => ({}),
  ClaudeSession: class {
    run = vi.fn();
  },
}));

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  vi.resetModules();
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-bot-disconnect-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("a disconnected leg is never a bot fallback", () => {
  it("drops a disconnected Claude Code leg from the fixed order and keeps the others", async () => {
    const { botCliLegOrder } = await import("./bot-cli-fallback.js");
    expect(await botCliLegOrder("balanced")).toEqual(["claude", "antigravity", "cursor", "grok"]);
    setLegDisconnected("claude", true);
    expect(await botCliLegOrder("balanced")).toEqual(["antigravity", "cursor", "grok"]);
  });

  it("drops a disconnected leg from the ladder order too", async () => {
    const { botCliLegOrder, setBotLadderSource } = await import("./bot-cli-fallback.js");
    setBotLadderSource(async () => ({
      quota: { cursorLeft: null, groups: {}, claudeOn: true, antiOn: false, grokOn: false },
    }));
    expect(await botCliLegOrder("balanced")).toContain("claude");
    setLegDisconnected("claude", true);
    const order = await botCliLegOrder("balanced");
    expect(order).not.toContain("claude");
    expect(order.slice().sort()).toEqual(["antigravity", "cursor", "grok"]);
  });
});

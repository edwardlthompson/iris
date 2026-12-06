import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveBotChatPolicy } from "./bot-chat-prefs.js";
import { saveBot } from "./bots-schedules.js";

let root = "";
let savedHome: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-bot-chat-prefs-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = root;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(root, { recursive: true, force: true });
});

describe("resolveBotChatPolicy", () => {
  it("uses the bot's Ask / Balanced when Chat prefs are empty", () => {
    const bot = saveBot({ name: "Shop", systemPrompt: "Find deals." });
    expect(resolveBotChatPolicy(bot)).toMatchObject({
      approval: "ask",
      tier: "balanced",
      disabledTiers: [],
      fromChatApproval: false,
    });
  });

  it("Chat Turbo wins over a bot saved as Ask", () => {
    writeFileSync(join(root, "ui-prefs.json"), JSON.stringify({ approval: "turbo" }));
    const bot = saveBot({ name: "Shop", systemPrompt: "Find deals.", approval: "ask" });
    expect(resolveBotChatPolicy(bot)).toMatchObject({
      approval: "turbo",
      fromChatApproval: true,
    });
  });

  it("skips Max and Performance when Chat has them off", () => {
    writeFileSync(
      join(root, "ui-prefs.json"),
      JSON.stringify({
        approval: "turbo",
        preset: "auto",
        disabledTiers: ["max", "performance"],
      }),
    );
    const bot = saveBot({
      name: "Shop",
      systemPrompt: "Find deals.",
      replyTier: "max",
    });
    const policy = resolveBotChatPolicy(bot);
    expect(policy.disabledTiers).toEqual(["performance", "max"]);
    // Max is off, so the floor snaps down to Balanced (Performance also off).
    expect(policy.tier).toBe("balanced");
    expect(policy.approval).toBe("turbo");
  });

  it("uses Chat's savings preset as the reply floor", () => {
    writeFileSync(
      join(root, "ui-prefs.json"),
      JSON.stringify({ preset: "savings", disabledTiers: [] }),
    );
    const bot = saveBot({ name: "Shop", systemPrompt: "Find deals.", replyTier: "max" });
    expect(resolveBotChatPolicy(bot)).toMatchObject({ tier: "savings" });
  });
});

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { botApproval, botReplyTier, listBots, saveBot } from "./bots-schedules.js";
import { parseTier } from "./tier-shift.js";

let root = "";
let savedHome: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-bot-approval-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = root;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(root, { recursive: true, force: true });
});

describe("bot approval level and reply tier", () => {
  it("a new bot starts at Ask and Balanced", () => {
    const bot = saveBot({ name: "Helper", systemPrompt: "Be brief." });
    expect(bot.approval).toBe("ask");
    expect(bot.replyTier).toBe("balanced");
  });

  it("keeps a valid level and tier, and falls back on unknown values", () => {
    const set = saveBot({
      name: "Helper",
      systemPrompt: "Be brief.",
      approval: "turbo",
      replyTier: "max",
    });
    expect(set).toMatchObject({ approval: "turbo", replyTier: "max" });
    const bad = saveBot({
      name: "Other",
      systemPrompt: "Be brief.",
      approval: "yolo" as never,
      replyTier: "huge" as never,
    });
    expect(bad).toMatchObject({ approval: "ask", replyTier: "balanced" });
  });

  it("an edit that does not send a level keeps the saved one", () => {
    const first = saveBot({ name: "Helper", systemPrompt: "Be brief.", approval: "auto" });
    const edited = saveBot({ id: first.id, name: "Helper", systemPrompt: "Be briefer." });
    expect(edited).toMatchObject({ approval: "auto", replyTier: "balanced" });
  });

  it("a bot saved before these settings existed reads as Ask and Balanced", () => {
    writeFileSync(
      join(root, "bots.json"),
      JSON.stringify([
        {
          id: "old1",
          name: "Old",
          systemPrompt: "Be brief.",
          mode: "repo",
          webSearch: true,
          createdAt: 1,
        },
      ]),
    );
    const old = listBots()[0]!;
    expect(botApproval(old)).toBe("ask");
    expect(botReplyTier(old)).toBe("balanced");
    expect(botApproval(undefined)).toBe("ask");
    expect(botReplyTier(undefined)).toBe("balanced");
  });

  it("parseTier accepts the four tier names only", () => {
    expect(parseTier("savings")).toBe("savings");
    expect(parseTier("max")).toBe("max");
    expect(parseTier("huge")).toBeNull();
    expect(parseTier(undefined)).toBeNull();
  });
});

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  asksForDepth,
  inferBotArchetype,
  isModelSkipped,
  measuredFirstToken,
  noteFirstToken,
  noteModelFailure,
  orderReplyModels,
  selectBestBotModel,
} from "./bot-router.js";

type Ranked = Parameters<typeof orderReplyModels>[0][number];
const HOUR = 60 * 60 * 1000;
const T0 = 1_000_000;

/** A ranked model with its benchmark score. Only the fields the ordering reads are real. */
function ranked(modelId: string, score: number): Ranked {
  return {
    modelId,
    name: modelId,
    archetype: "chat",
    score,
    costOutPerM: 1,
    signals: [],
    band: "balanced",
  } as Ranked;
}

describe("archetype reads the user's message, and drops daily and today", () => {
  it("a casual message is chat, even when it says daily or today", () => {
    expect(inferBotArchetype("Give me my daily check-in")).toBe("chat");
    expect(inferBotArchetype("How is today going for you?")).toBe("chat");
  });

  it("a news request is still research", () => {
    expect(inferBotArchetype("Latest news headlines, please")).toBe("research");
  });
});

describe("a model with three HTTP 400 or 5xx failures from a bot is skipped for that bot for an hour", () => {
  it("is skipped after the third failure, for that bot only", () => {
    noteModelFailure("bot-skip-a", "pool:venice/skip-a", 400, T0);
    noteModelFailure("bot-skip-a", "venice/skip-a", 503, T0 + 1_000);
    expect(isModelSkipped("bot-skip-a", "venice/skip-a", T0 + 2_000)).toBe(false);
    noteModelFailure("bot-skip-a", "venice/skip-a", 500, T0 + 2_000);
    expect(isModelSkipped("bot-skip-a", "venice/skip-a", T0 + 2_001)).toBe(true);
    expect(isModelSkipped("bot-skip-a", "pool:venice/skip-a", T0 + 2_001)).toBe(true);
    expect(isModelSkipped("bot-skip-b", "venice/skip-a", T0 + 2_001)).toBe(false);
    expect(isModelSkipped("bot-skip-a", "venice/skip-other", T0 + 2_001)).toBe(false);
  });

  it("the skip ends an hour after the third failure", () => {
    expect(isModelSkipped("bot-skip-a", "venice/skip-a", T0 + 2_000 + HOUR - 1)).toBe(true);
    expect(isModelSkipped("bot-skip-a", "venice/skip-a", T0 + 2_000 + HOUR)).toBe(false);
  });

  it("rate limits, 404s and failures with no status do not count", () => {
    for (let i = 0; i < 5; i += 1) {
      noteModelFailure("bot-skip-c", "venice/skip-c", 429, T0 + i);
      noteModelFailure("bot-skip-c", "venice/skip-c", 404, T0 + i);
      noteModelFailure("bot-skip-c", "venice/skip-c", undefined, T0 + i);
    }
    expect(isModelSkipped("bot-skip-c", "venice/skip-c", T0 + 10)).toBe(false);
  });

  it("failures more than an hour apart do not add up", () => {
    noteModelFailure("bot-skip-d", "venice/skip-d", 400, T0);
    noteModelFailure("bot-skip-d", "venice/skip-d", 400, T0 + 1_000);
    noteModelFailure("bot-skip-d", "venice/skip-d", 400, T0 + HOUR + 2_000);
    expect(isModelSkipped("bot-skip-d", "venice/skip-d", T0 + HOUR + 2_001)).toBe(false);
  });
});

describe("the reply tier is ordered by measured first token, unless the prompt asks for depth", () => {
  it("a fast model is ahead of a slightly better one that answers slowly", () => {
    noteFirstToken("pool:venice/ord-fast", 1_000);
    noteFirstToken("venice/ord-slow", 9_000);
    expect(measuredFirstToken("venice/ord-fast")).toBe(1_000);
    const out = orderReplyModels(
      [ranked("pool:venice/ord-slow", 85), ranked("pool:venice/ord-fast", 80)],
      { deep: false },
    );
    expect(out.map((m) => m.modelId)).toEqual(["pool:venice/ord-fast", "pool:venice/ord-slow"]);
  });

  it("a prompt that asks for depth keeps the benchmark order", () => {
    noteFirstToken("venice/dep-fast", 1_000);
    noteFirstToken("venice/dep-slow", 9_000);
    const out = orderReplyModels(
      [ranked("pool:venice/dep-fast", 80), ranked("pool:venice/dep-slow", 85)],
      { deep: true },
    );
    expect(out.map((m) => m.modelId)).toEqual(["pool:venice/dep-slow", "pool:venice/dep-fast"]);
  });

  it("a model the bot has failed on three times is left out", () => {
    for (let i = 0; i < 3; i += 1) noteModelFailure("bot-ord", "venice/ord-x", 400, T0);
    const out = orderReplyModels(
      [ranked("pool:venice/ord-x", 90), ranked("pool:venice/ord-y", 80)],
      { deep: true, botId: "bot-ord", now: T0 + 1 },
    );
    expect(out.map((m) => m.modelId)).toEqual(["pool:venice/ord-y"]);
  });
});

describe("only plain words for depth ask for quality first", () => {
  it("in depth, in-depth, thorough and comprehensive ask for depth", () => {
    expect(asksForDepth("Give me an in-depth review")).toBe(true);
    expect(asksForDepth("Please go in depth")).toBe(true);
    expect(asksForDepth("Be thorough")).toBe(true);
    expect(asksForDepth("A comprehensive overview")).toBe(true);
  });

  it("a quick question, or deep learning, does not ask for depth", () => {
    expect(asksForDepth("Quick question: what time is it?")).toBe(false);
    expect(asksForDepth("Tell me about deep learning")).toBe(false);
  });
});

describe("selectBestBotModel orders by speed unless the prompt asks for depth", () => {
  let dir = "";
  let savedSnapshot: string | undefined;
  let savedHome: string | undefined;
  const available = ["venice/sel-quick", "venice/sel-best"];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-router-failures-"));
    savedSnapshot = process.env.IRIS_LADDER_SNAPSHOT;
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    const file = join(dir, "snapshot.json");
    writeFileSync(
      file,
      JSON.stringify({
        byCategory: {
          knowledge: [
            { name: "venice/sel-quick", score: 80, cost: 1, band: "balanced" },
            { name: "venice/sel-best", score: 85, cost: 1, band: "balanced" },
          ],
        },
      }),
    );
    process.env.IRIS_LADDER_SNAPSHOT = file;
  });

  afterEach(() => {
    if (savedSnapshot === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
    else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshot;
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(dir, { recursive: true, force: true });
  });

  it("a plain prompt takes the model that sends its first token sooner", async () => {
    noteFirstToken("venice/sel-quick", 1_000);
    noteFirstToken("venice/sel-best", 9_000);
    const picked = await selectBestBotModel({
      prompt: "Tell me about photosynthesis",
      availableModels: available,
      tier: "balanced",
    });
    expect(picked.modelId).toBe("pool:venice/sel-quick");
  });

  it("a prompt that asks for depth takes the best benchmark score first", async () => {
    const picked = await selectBestBotModel({
      prompt: "Give me an in-depth explanation of photosynthesis",
      availableModels: available,
      tier: "balanced",
    });
    expect(picked.modelId).toBe("pool:venice/sel-best");
  });

  it("a model the bot has failed on three times is passed over for that bot", async () => {
    for (let i = 0; i < 3; i += 1) noteModelFailure("bot-sel", "venice/sel-best", 400);
    const picked = await selectBestBotModel({
      prompt: "Give me an in-depth explanation of photosynthesis",
      availableModels: available,
      tier: "balanced",
      botId: "bot-sel",
    });
    expect(picked.modelId).toBe("pool:venice/sel-quick");
  });
});

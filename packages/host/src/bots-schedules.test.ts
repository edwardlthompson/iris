import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BotMonthlyCapUsdSchema, listBots, saveBot } from "./bots-schedules.js";

describe("bots-schedules monthlyCapUsd (S87-01)", () => {
  let dir = "";
  let prev: string | undefined;

  beforeEach(() => {
    prev = process.env.IRIS_HOME;
    dir = mkdtempSync(join(tmpdir(), "iris-bot-cap-"));
    process.env.IRIS_HOME = dir;
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prev;
    rmSync(dir, { recursive: true, force: true });
  });

  it("defaults monthlyCapUsd to null and persists positive caps or explicit null clear", () => {
    const created = saveBot({ name: "Scout", systemPrompt: "Watch repos" });
    expect(created.monthlyCapUsd).toBeNull();
    expect(listBots()[0]?.monthlyCapUsd).toBeNull();

    const capped = saveBot({
      id: created.id,
      name: "Scout",
      systemPrompt: "Watch repos",
      monthlyCapUsd: 2.5,
    });
    expect(capped.monthlyCapUsd).toBe(2.5);

    const kept = saveBot({ id: created.id, name: "Scout", systemPrompt: "Watch repos" });
    expect(kept.monthlyCapUsd).toBe(2.5);

    const cleared = saveBot({
      id: created.id,
      name: "Scout",
      systemPrompt: "Watch repos",
      monthlyCapUsd: null,
    });
    expect(cleared.monthlyCapUsd).toBeNull();
  });

  it("rejects zero, negative, non-finite, and non-numeric caps", () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "2.5"]) {
      expect(BotMonthlyCapUsdSchema.safeParse(bad).success).toBe(false);
      expect(() => saveBot({ name: "Bad", systemPrompt: "x", monthlyCapUsd: bad })).toThrow(
        /Monthly spend cap/i,
      );
    }
  });
});

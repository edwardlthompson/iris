import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendBotThread, summarizeBotUsage } from "./bot-threads.js";

describe("summarizeBotUsage", () => {
  const prevHome = process.env.IRIS_HOME;
  let dir = "";

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = "";
  });

  it("totals bot runs and 24h spend from persistent thread entries", () => {
    dir = mkdtempSync(join(tmpdir(), "iris-bot-usage-"));
    process.env.IRIS_HOME = dir;
    const now = 1_700_000_000_000;
    appendBotThread("b1", { role: "user", text: "q", at: now - 10_000 });
    appendBotThread("b1", { role: "bot", text: "old", costUsd: 0.1, at: now - 90_000_000 });
    appendBotThread("b1", { role: "schedule", text: "fresh", costUsd: 0.25, at: now - 1000 });

    const u = summarizeBotUsage("b1", now);
    expect(u.runs).toBe(2);
    expect(u.runs24h).toBe(1);
    expect(u.costUsd).toBeCloseTo(0.35);
    expect(u.cost24hUsd).toBeCloseTo(0.25);
    expect(u.lastAt).toBe(now - 1000);
  });
});

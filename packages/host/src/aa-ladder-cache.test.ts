import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A small export: one model, one coding-agent metric. Enough for buildAaCategoryLadders to produce a board.
const DATASET = {
  models: [{ id: "acme/widget-1", name: "Widget 1" }],
  scores: [
    {
      modelId: "acme/widget-1",
      source: "aa-api",
      metric: "aa_frontiercode_2",
      value: 0.5,
      unit: "ratio",
    },
  ],
};

function okFetch(): typeof fetch {
  return vi.fn(
    async () => new Response(JSON.stringify({ dataset: DATASET }), { status: 200 }),
  ) as unknown as typeof fetch;
}

function failFetch(): typeof fetch {
  return vi.fn(async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;
}

async function loadModule() {
  vi.resetModules();
  return import("./benchmark-ladder.js");
}

describe("getLiveAaCategoryLadders", () => {
  let home: string;
  let previousHome: string | undefined;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "iris-aa-cache-"));
    previousHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
    vi.useRealTimers();
  });

  afterEach(() => {
    if (previousHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = previousHome;
    rmSync(home, { recursive: true, force: true });
    vi.useRealTimers();
  });

  it("fetches the export and builds the category boards", async () => {
    const { getLiveAaCategoryLadders } = await loadModule();
    const fetchImpl = okFetch();
    const ladders = await getLiveAaCategoryLadders(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(ladders?.aa_coding_agent["widget 1"]).toBe(50);
  });

  it("returns null and backs off after a failed fetch, instead of retrying on every status", async () => {
    const { getLiveAaCategoryLadders } = await loadModule();
    const fetchImpl = failFetch();
    expect(await getLiveAaCategoryLadders(fetchImpl)).toBeNull();
    expect(await getLiveAaCategoryLadders(fetchImpl)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps the last good copy on disk across a restart, so a failed fetch does not empty the scores", async () => {
    // Stub fetches never write to disk; only the real endpoint does. Seed the file the way a real fetch leaves it.
    writeFileSync(
      join(home, "aa-ladders-cache.json"),
      JSON.stringify({ at: Date.now(), ladders: { aa_coding_agent: { "widget 1": 50 } } }),
    );

    const restarted = await loadModule();
    const fetchImpl = failFetch();
    const ladders = await restarted.getLiveAaCategoryLadders(fetchImpl);
    expect(ladders?.aa_coding_agent["widget 1"]).toBe(50);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not write the disk copy when the fetch is a stub", async () => {
    const { getLiveAaCategoryLadders } = await loadModule();
    await getLiveAaCategoryLadders(okFetch());
    expect(existsSync(join(home, "aa-ladders-cache.json"))).toBe(false);
  });

  it("answers a stale copy at once and refreshes in the background", async () => {
    const { getLiveAaCategoryLadders } = await loadModule();
    const seeded = {
      at: Date.now() - 7 * 60 * 60 * 1000,
      ladders: { aa_coding_agent: { "old model": 40 } },
    };
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, "aa-ladders-cache.json"), JSON.stringify(seeded));

    const fetchImpl = okFetch();
    const ladders = await getLiveAaCategoryLadders(fetchImpl);
    expect(ladders?.aa_coding_agent).toEqual({ "old model": 40 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("uses a fresh disk copy without any request", async () => {
    const { getLiveAaCategoryLadders } = await loadModule();
    const seeded = { at: Date.now(), ladders: { aa_coding_agent: { "saved model": 61 } } };
    writeFileSync(join(home, "aa-ladders-cache.json"), JSON.stringify(seeded));
    const fetchImpl = okFetch();
    const ladders = await getLiveAaCategoryLadders(fetchImpl);
    expect(ladders?.aa_coding_agent).toEqual({ "saved model": 61 });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(readFileSync(join(home, "aa-ladders-cache.json"), "utf8")).toContain("saved model");
  });
});

import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageBenchLog } from "@iris/ledger";
import { FakeImageEngine, createImageRegistry } from "@iris/pool";
import { BENCH_PROMPTS, measureEngines, planMeasurement } from "./image-measure.js";

async function setup(engines: FakeImageEngine[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-measure-"));
  const registry = createImageRegistry();
  for (const e of engines) registry.add(e);
  return { registry, bench: new ImageBenchLog(dir) };
}
const signal = () => new AbortController().signal;

describe("planMeasurement", () => {
  it("shows the cloud cost first and counts local engines as free", async () => {
    const infos = await Promise.all([
      new FakeImageEngine({ id: "local" }).describe(),
      new FakeImageEngine({ id: "cloud", kind: "cloud" }).describe(),
    ]);
    const plan = planMeasurement(infos);
    expect(plan.engines.map((e) => [e.id, e.images])).toEqual([
      ["local", BENCH_PROMPTS.length],
      ["cloud", BENCH_PROMPTS.length],
    ]);
    expect(plan.totalCostUsd).toBeCloseTo(0.04 * BENCH_PROMPTS.length);
    expect(plan.priceUnknown).toBe(false);
  });

  it("flags a cloud engine whose price is unknown", async () => {
    const info = await new FakeImageEngine({
      id: "c",
      kind: "cloud",
      info: { pricePerImageUsd: null },
    }).describe();
    expect(planMeasurement([info]).priceUnknown).toBe(true);
  });
});

describe("measureEngines", () => {
  it("writes one benchmark row per image, per engine", async () => {
    const { registry, bench } = await setup([
      new FakeImageEngine({ id: "a" }),
      new FakeImageEngine({ id: "b" }),
    ]);
    const out = await measureEngines({ registry, bench, capUsd: 1, signal: signal() });
    expect(out.measured).toEqual([
      { id: "a", images: BENCH_PROMPTS.length },
      { id: "b", images: BENCH_PROMPTS.length },
    ]);
    const rows = await bench.read();
    expect(rows).toHaveLength(2 * BENCH_PROMPTS.length);
    expect(rows.every((r) => r.source === "benchmark" && r.quality === null)).toBe(true);
  });

  it("skips a cloud engine that would pass the spend cap, and spends nothing on it", async () => {
    const cloud = new FakeImageEngine({ id: "cloud", kind: "cloud" });
    const { registry, bench } = await setup([cloud]);
    const out = await measureEngines({ registry, bench, capUsd: 0.05, signal: signal() });
    expect(out.skipped[0]?.id).toBe("cloud");
    expect(cloud.runs).toBe(0);
    expect(out.spentUsd).toBe(0);
  });

  it("uses Safe prompts only, so a Safe-only engine is measured and nothing unrestricted is sent", async () => {
    expect(BENCH_PROMPTS.every((p) => !/nude|nsfw|explicit/i.test(p.prompt))).toBe(true);
  });

  it("reports an engine that fails and moves on to the next", async () => {
    const { registry, bench } = await setup([
      new FakeImageEngine({ id: "bad", failWith: "out of memory" }),
      new FakeImageEngine({ id: "good" }),
    ]);
    const out = await measureEngines({ registry, bench, capUsd: 1, signal: signal() });
    expect(out.skipped).toEqual([{ id: "bad", reason: expect.stringMatching(/out of memory/) }]);
    expect(out.measured.map((m) => m.id)).toEqual(["good"]);
  });

  it("stops when the run is aborted", async () => {
    const eng = new FakeImageEngine({ id: "a" });
    const { registry, bench } = await setup([eng]);
    const ac = new AbortController();
    ac.abort();
    await measureEngines({ registry, bench, capUsd: 1, signal: ac.signal });
    expect(eng.runs).toBe(0);
  });
});

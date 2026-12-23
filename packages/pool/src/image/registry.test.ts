import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import { FakeImageEngine } from "./fake-engine.js";
import { createImageRegistry, orderPool, runImageJob, splitBatch } from "./registry.js";

const job: ImageJob = {
  prompt: "a fox",
  width: 1024,
  height: 1024,
  count: 1,
  op: "generate",
  contentMode: "safe",
};
const run = (reg: ReturnType<typeof createImageRegistry>, ids: string[], j = job) =>
  runImageJob({
    registry: reg,
    order: ids,
    job: j,
    onProgress: () => undefined,
    signal: new AbortController().signal,
  });

describe("image registry", () => {
  it("produces an image through a fake engine with progress", async () => {
    const reg = createImageRegistry();
    reg.add(new FakeImageEngine({ id: "fake" }));
    const steps: number[] = [];
    const out = await runImageJob({
      registry: reg,
      order: ["fake"],
      job,
      onProgress: (p) => steps.push(p.step),
      signal: new AbortController().signal,
    });
    expect(out.result.engineId).toBe("fake");
    expect(out.result.images).toHaveLength(1);
    expect(steps.length).toBeGreaterThan(0);
    expect(out.tried).toEqual(["fake"]);
  });

  it("hands the input picture to the engine with the job", async () => {
    const reg = createImageRegistry();
    const engine = new FakeImageEngine({ id: "fake" });
    reg.add(engine);
    const image = new Uint8Array([1, 2, 3]);
    await runImageJob({
      registry: reg,
      order: ["fake"],
      job: { ...job, op: "upscale", inputImageId: "img1" },
      input: { image },
      onProgress: () => undefined,
      signal: new AbortController().signal,
    });
    expect(engine.lastInput?.image).toEqual(image);
  });

  it("moves down the list when an engine fails, and records why", async () => {
    const reg = createImageRegistry();
    reg.add(new FakeImageEngine({ id: "a", failWith: "quota exceeded" }));
    reg.add(new FakeImageEngine({ id: "b" }));
    const out = await run(reg, ["a", "b"]);
    expect(out.result.engineId).toBe("b");
    expect(out.skipped).toEqual([{ id: "a", reason: "quota exceeded" }]);
  });

  it("skips an engine that reports down without running it", async () => {
    const reg = createImageRegistry();
    const down = new FakeImageEngine({ id: "down", healthState: "down" });
    reg.add(down);
    reg.add(new FakeImageEngine({ id: "up" }));
    const out = await run(reg, ["down", "up"]);
    expect(out.result.engineId).toBe("up");
    expect(down.runs).toBe(0);
  });

  it("throws with every reason when no engine can run", async () => {
    const reg = createImageRegistry();
    reg.add(new FakeImageEngine({ id: "a", failWith: "oom" }));
    await expect(run(reg, ["a"])).rejects.toThrow(/a: oom/);
  });

  it("stops at once when the run is aborted and tries nothing else", async () => {
    const reg = createImageRegistry();
    const a = new FakeImageEngine({ id: "a" });
    const b = new FakeImageEngine({ id: "b" });
    reg.add(a);
    reg.add(b);
    const ac = new AbortController();
    ac.abort();
    await expect(
      runImageJob({
        registry: reg,
        order: ["a", "b"],
        job,
        onProgress: () => undefined,
        signal: ac.signal,
      }),
    ).rejects.toThrow(/stopped/);
    expect(a.runs + b.runs).toBe(0);
  });

  it("gives each engine its own rewritten job", async () => {
    const reg = createImageRegistry();
    reg.add(new FakeImageEngine({ id: "a", failWith: "oom" }));
    reg.add(new FakeImageEngine({ id: "b" }));
    const out = await runImageJob({
      registry: reg,
      order: ["a", "b"],
      job,
      jobFor: (id, j) => ({ ...j, prompt: `${j.prompt} for ${id}` }),
      onProgress: () => undefined,
      signal: new AbortController().signal,
    });
    expect(out.result.sentPrompt).toBe("a fox for b");
  });

  it("runs one job at a time on a local engine", async () => {
    const reg = createImageRegistry();
    const eng = new FakeImageEngine({ id: "gpu", kind: "local", delayMs: 20 });
    reg.add(eng);
    await Promise.all([run(reg, ["gpu"]), run(reg, ["gpu"]), run(reg, ["gpu"])]);
    expect(eng.maxConcurrent).toBe(1);
  });
});

describe("refusals", () => {
  const refusing = (id: string) =>
    new FakeImageEngine({ id, refuseWith: "Content policy violation: this prompt was rejected" });

  it("with stopOnRefusal, a model's refusal is the answer and no other engine is tried", async () => {
    const reg = createImageRegistry();
    const first = refusing("safe-a");
    const second = new FakeImageEngine({ id: "safe-b" });
    reg.add(first);
    reg.add(second);
    await expect(
      runImageJob({
        registry: reg,
        order: ["safe-a", "safe-b"],
        job,
        onProgress: () => undefined,
        signal: new AbortController().signal,
        stopOnRefusal: true,
      }),
    ).rejects.toThrow(/Content policy violation/);
    expect(second.runs).toBe(0);
  });

  it("without stopOnRefusal, a refusal moves on to the next engine", async () => {
    const reg = createImageRegistry();
    reg.add(refusing("cloud"));
    reg.add(new FakeImageEngine({ id: "local", kind: "local" }));
    const out = await run(reg, ["cloud", "local"]);
    expect(out.result.engineId).toBe("local");
    expect(out.skipped[0]?.reason).toMatch(/Content policy violation/);
  });

  it("a technical failure moves on even when stopOnRefusal is set", async () => {
    const reg = createImageRegistry();
    reg.add(new FakeImageEngine({ id: "a", failWith: "quota exceeded" }));
    reg.add(new FakeImageEngine({ id: "b" }));
    const out = await runImageJob({
      registry: reg,
      order: ["a", "b"],
      job,
      onProgress: () => undefined,
      signal: new AbortController().signal,
      stopOnRefusal: true,
    });
    expect(out.result.engineId).toBe("b");
  });
});

describe("pool ordering", () => {
  const infos = [
    { id: "a", price: 0.04, seconds: 30 },
    { id: "b", price: 0, seconds: 90 },
    { id: "c", price: null, seconds: null },
  ];
  const health = { a: "healthy", b: "healthy", c: "down" } as const;

  it("first-healthy keeps the configured order and drops unhealthy engines", () => {
    expect(orderPool("first-healthy", ["c", "a", "b"], infos, health)).toEqual(["a", "b"]);
  });
  it("cheapest puts the lowest price first and unknown last", () => {
    expect(orderPool("cheapest", ["a", "b", "c"], infos, { ...health, c: "healthy" })).toEqual([
      "b",
      "a",
      "c",
    ]);
  });
  it("fastest uses measured seconds and puts unmeasured engines last", () => {
    expect(orderPool("fastest", ["b", "a", "c"], infos, { ...health, c: "healthy" })).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
  it("spread splits a batch evenly across engines", () => {
    expect(splitBatch(5, ["a", "b"])).toEqual([
      { id: "a", count: 3 },
      { id: "b", count: 2 },
    ]);
    expect(splitBatch(1, ["a", "b"])).toEqual([{ id: "a", count: 1 }]);
    expect(splitBatch(3, [])).toEqual([]);
  });
});

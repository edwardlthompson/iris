import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageBenchLog, summarizeImageBench } from "./image-bench.js";

const row = (over = {}) => ({
  at: 1,
  engineId: "a",
  model: null,
  category: "photo" as const,
  seconds: 10,
  costUsd: 0.04,
  quality: 1 as number | null,
  source: "benchmark" as const,
  ...over,
});

describe("ImageBenchLog", () => {
  it("appends rows and reads them back after a restart", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-bench-"));
    const log = new ImageBenchLog(dir);
    await log.append(row());
    await log.append(row({ engineId: "b", seconds: 30 }));
    const again = new ImageBenchLog(dir);
    expect((await again.read()).map((r) => r.engineId)).toEqual(["a", "b"]);
  });

  it("refuses a row that does not match the schema and keeps the file clean", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-bench-"));
    const log = new ImageBenchLog(dir);
    await expect(log.append(row({ seconds: -1 }))).rejects.toThrow();
    expect(await log.read()).toEqual([]);
  });

  it("skips a damaged line instead of failing the whole read", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-bench-"));
    const log = new ImageBenchLog(dir);
    await log.append(row());
    const { appendFile } = await import("node:fs/promises");
    await appendFile(path.join(dir, "image-bench.ndjson"), "{not json\n");
    expect(await log.read()).toHaveLength(1);
  });
});

describe("summarizeImageBench", () => {
  it("averages per engine and category, and ignores rows with no opinion for quality", () => {
    const s = summarizeImageBench([
      row({ quality: 1, seconds: 10, costUsd: 0.04 }),
      row({ quality: 0, seconds: 20, costUsd: 0.06 }),
      row({ quality: null, seconds: 30, costUsd: 0.02 }),
      row({ engineId: "b", category: "logo-vector" }),
    ]);
    const a = s.find((x) => x.engineId === "a" && x.category === "photo");
    expect(a).toMatchObject({ n: 3, quality: 0.5, qualityN: 2 });
    expect(a?.seconds).toBeCloseTo(20);
    expect(a?.costUsd).toBeCloseTo(0.04);
    expect(s).toHaveLength(2);
  });

  it("reports null quality when nobody has judged an engine yet", () => {
    const s = summarizeImageBench([row({ quality: null })]);
    expect(s[0]?.quality).toBeNull();
  });
});

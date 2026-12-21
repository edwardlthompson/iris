import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseBenchArgs } from "./cli.js";
import {
  ALL_BENCH_PACKS,
  formatBenchReport,
  listBenchPacks,
  readLatestBenchReport,
  selectBenchTasks,
} from "./index.js";
import { saveBenchReport } from "./helpers.js";
import { ALL_PACK_IDS } from "./types.js";

describe("unified eval bench suite", () => {
  it("registers all 16 repo-backed benchmark packs with 102 unique tasks", () => {
    expect(ALL_BENCH_PACKS.map((p) => p.id)).toEqual([...ALL_PACK_IDS]);
    const listed = listBenchPacks();
    expect(listed).toHaveLength(16);
    const ids = new Set<string>();
    let total = 0;
    for (const pack of listed) {
      expect(pack.totalTasks).toBeGreaterThanOrEqual(4);
      total += pack.totalTasks;
      for (const t of pack.tasks) {
        expect(ids.has(t.id)).toBe(false);
        ids.add(t.id);
      }
    }
    expect(total).toBe(102);
  });

  it("selects 32 quick tasks (2 per pack) and filters packs accurately", () => {
    const quick = selectBenchTasks({ quick: true });
    expect(quick).toHaveLength(32);
    const subset = selectBenchTasks({ packs: ["ifeval", "swebench"], limitPerPack: 2 });
    expect(subset).toHaveLength(4);
    expect(subset.every((t) => t.pack === "ifeval" || t.pack === "swebench")).toBe(true);
  });

  it("parses CLI flags for local, venice, both, packs, quick, json, and list", () => {
    expect(
      parseBenchArgs(["--leg", "both", "--pack", "ifeval,coding", "--quick", "--json"]),
    ).toMatchObject({
      legs: ["local", "venice"],
      packs: ["ifeval", "coding"],
      quick: true,
      json: true,
    });
    expect(parseBenchArgs(["--list"]).list).toBe(true);
    expect(() => parseBenchArgs(["--pack", "nope"])).toThrow(/Unknown pack/);
  });

  it("persists and formats bench reports cleanly", () => {
    const prev = process.env.IRIS_HOME;
    const tmp = mkdtempSync(join(tmpdir(), "iris-bench-rep-"));
    process.env.IRIS_HOME = tmp;
    try {
      const report = {
        startedAt: "2026-12-21T00:00:00Z",
        finishedAt: "2026-12-21T00:01:00Z",
        packs: ["ifeval" as const],
        quick: true,
        legs: [
          {
            leg: "local" as const,
            model: "ollama:qwen3.5:27b",
            total: 1,
            passed: 1,
            failed: 0,
            passRate: 100,
            totalMs: 1200,
            totalCostUsd: 0,
            byPack: { ifeval: { passed: 1, total: 1 } },
          },
        ],
        results: [],
      };
      saveBenchReport(report);
      expect(readLatestBenchReport()).toEqual(report);
      expect(formatBenchReport(report)).toContain("1/1 (100%)");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("double-checks embedded CRUXEval ground-truth answers in JS", () => {
    // CX01
    const f = (arr: number[]) => {
      const out: number[] = [];
      for (let i = arr.length - 1; i >= 0; i -= 2) out.push(arr[i]! * 2 + (i % 2));
      return out;
    };
    expect(f([3, 1, 4, 1, 5, 9])).toEqual([19, 3, 3]);
    // CX02
    expect((14 * 3 + 4) ^ 1).toBe(47);
    // CX03
    expect("abcdefg".slice(1, 5).split("").reverse().join("-")).toBe("e-d-c-b");
    // CX04
    const a = { x: 2, y: 5 };
    const b = { ...a, x: a.y + 1, z: 3 };
    const c = Object.assign({ y: 10 }, b);
    expect(c.x + c.y + c.z).toBe(14);
    // CX07
    expect(["1", "2", "10"].map(parseInt)).toEqual([1, NaN, 2]);
    // CX08
    const n = 23;
    expect([n % 3, n % 5, n % 7]).toEqual([2, 3, 2]);
  });
});

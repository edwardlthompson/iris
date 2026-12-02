import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { stalenessBadge, guardrails } from "./lib/refresh-benchmarks-core.mjs";
import { snapshotAgeMs } from "./refresh-benchmarks.mjs";

test("a missing ladder snapshot is infinitely old, so the next run refreshes it", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-bench-"));
  assert.equal(snapshotAgeMs(path.join(dir, "missing.json")), Infinity);
});

test("snapshot age reads savedAt, not the file mtime", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-bench-"));
  const file = path.join(dir, "ladder-snapshot.json");
  const twoHoursAgo = Date.now() - 2 * 3_600_000;
  await writeFile(file, JSON.stringify({ savedAt: twoHoursAgo, categories: {} }), "utf8");
  const age = snapshotAgeMs(file);
  assert.ok(age >= 2 * 3_600_000 && age < 2 * 3_600_000 + 60_000, `age was ${age}`);
});

test("31-day-old table shows est. stale badge", () => {
  const fetched = new Date(Date.now() - 31 * 86_400_000).toISOString();
  assert.equal(stalenessBadge(fetched), "est. stale");
});

test("guardrails reject empty and out-of-band scores", () => {
  assert.ok(guardrails([]).length > 0);
  assert.ok(guardrails([{ model: "x", effort: "a", score: 90, usd_per_task: 1, tok_per_task: 1, steps: 1 }]).length > 0);
});

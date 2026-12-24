import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { stalenessBadge, guardrails } from "./lib/refresh-benchmarks-core.mjs";
import { readFile } from "node:fs/promises";
import { reconcileVeniceModels, refreshVeniceList, snapshotAgeMs, veniceListIsDue } from "./refresh-benchmarks.mjs";

test("the Venice list is refreshed at most once a day, so hourly checks do not rewrite it", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  assert.equal(veniceListIsDue(now - 23 * 3_600_000, now), false);
  assert.equal(veniceListIsDue(now - 25 * 3_600_000, now), true);
  assert.equal(veniceListIsDue(undefined, now), true);
});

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

test("Venice reconcile adds new ids and reports ids Venice no longer lists as retired", () => {
  const r = reconcileVeniceModels(["minimax-m2-5", "qwen-3-8-max"], ["qwen-3-8-max", "minimax-m4"]);
  assert.deepEqual(r.models, ["qwen-3-8-max", "minimax-m4"]);
  assert.deepEqual(r.added, ["minimax-m4"]);
  assert.deepEqual(r.retired, ["minimax-m2-5"]);
});

test("Venice reconcile keeps the previous list when Venice returns nothing", () => {
  const r = reconcileVeniceModels(["minimax-m2-5", "qwen-3-8-max"], []);
  assert.deepEqual(r.models, ["minimax-m2-5", "qwen-3-8-max"]);
  assert.deepEqual(r.retired, []);
});

test("refreshVeniceList writes the live list and the retired ids, and reads no key", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-venice-"));
  const file = path.join(dir, "venice-models.json");
  await writeFile(file, JSON.stringify({ models: ["minimax-m2-5"] }), "utf8");
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, headers: init?.headers });
    return { ok: true, json: async () => ({ data: [{ id: "minimax-m4" }, { id: "qwen-3-8-max" }] }) };
  };
  const r = await refreshVeniceList({ fetchImpl, path: file, now: () => 1234 });
  assert.deepEqual(r.retired, ["minimax-m2-5"]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://api.venice.ai/api/v1/models");
  assert.equal(seen[0].headers, undefined);
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.equal(saved.savedAt, 1234);
  assert.deepEqual(saved.models, ["minimax-m4", "qwen-3-8-max"]);
});

test("refreshVeniceList throws on an HTTP error and leaves the saved list alone", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-venice-"));
  const file = path.join(dir, "venice-models.json");
  await writeFile(file, JSON.stringify({ models: ["qwen-3-8-max"] }), "utf8");
  await assert.rejects(
    refreshVeniceList({ fetchImpl: async () => ({ ok: false, status: 503 }), path: file }),
    /HTTP 503/,
  );
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).models, ["qwen-3-8-max"]);
});

test("a retirement stays on the record after later runs find nothing new", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-venice-"));
  const file = path.join(dir, "venice-models.json");
  await writeFile(file, JSON.stringify({ models: ["z-ai-glm-5-turbo", "qwen-3-8-max"] }), "utf8");
  const fetchImpl = async () => ({ ok: true, json: async () => ({ data: [{ id: "qwen-3-8-max" }] }) });
  await refreshVeniceList({ fetchImpl, path: file, now: () => Date.parse("2026-12-23T12:00:00Z") });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).retiredModels, [
    { id: "z-ai-glm-5-turbo", retiredOn: "2026-12-23" },
  ]);
  // The next day Venice still does not list it. Nothing is newly retired, but the record keeps the first date.
  const next = await refreshVeniceList({ fetchImpl, path: file, now: () => Date.parse("2026-12-24T12:00:00Z") });
  assert.deepEqual(next.retired, []);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).retiredModels, [
    { id: "z-ai-glm-5-turbo", retiredOn: "2026-12-23" },
  ]);
});

test("a retired id that Venice lists again comes off the record", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-venice-"));
  const file = path.join(dir, "venice-models.json");
  await writeFile(
    file,
    JSON.stringify({ models: ["qwen-3-8-max"], retiredModels: [{ id: "z-ai-glm-5-turbo", retiredOn: "2026-12-23" }] }),
    "utf8",
  );
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ data: [{ id: "qwen-3-8-max" }, { id: "z-ai-glm-5-turbo" }] }),
  });
  await refreshVeniceList({ fetchImpl, path: file, now: () => Date.parse("2026-12-24T12:00:00Z") });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).retiredModels, []);
});

test("an empty Venice answer is an outage, so the record stays as it was", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-venice-"));
  const file = path.join(dir, "venice-models.json");
  await writeFile(
    file,
    JSON.stringify({ models: ["qwen-3-8-max"], retiredModels: [{ id: "z-ai-glm-5-turbo", retiredOn: "2026-12-23" }] }),
    "utf8",
  );
  const fetchImpl = async () => ({ ok: true, json: async () => ({ data: [] }) });
  await refreshVeniceList({ fetchImpl, path: file, now: () => Date.parse("2026-12-24T12:00:00Z") });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).retiredModels, [
    { id: "z-ai-glm-5-turbo", retiredOn: "2026-12-23" },
  ]);
});

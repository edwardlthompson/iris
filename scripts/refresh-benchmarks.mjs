#!/usr/bin/env node
/**
 * Daily benchmark job for Iris.
 * Checks apps/phone/www/ladder-snapshot.json; if missing or older than 24h (or --force), downloads the LLMBenchmark.ai
 * export once and writes the snapshot: every category's cards and its chart geometry (see ladder-build.js). The phone
 * reads that file and never downloads the export itself.
 * Scheduled daily by .github/workflows/benchmarks-daily.yml, and run at host startup and every 24h by packages/host.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EXPORT_URL, buildSnapshot } from "../apps/phone/www/ladder-build.js";

const SNAPSHOT_PATH = join(process.cwd(), "apps", "phone", "www", "ladder-snapshot.json");
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const force = process.argv.includes("--force");

export function snapshotAgeMs(path = SNAPSHOT_PATH) {
  if (!existsSync(path)) return Infinity;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed.savedAt === "number") return Date.now() - parsed.savedAt;
  } catch {}
  return Date.now() - statSync(path).mtimeMs;
}

export async function refreshBenchmarksIfStale({ forceRefresh = false } = {}) {
  const ageMs = snapshotAgeMs(SNAPSHOT_PATH);
  if (!forceRefresh && ageMs < MAX_AGE_MS) {
    const hrs = (ageMs / 3_600_000).toFixed(1);
    console.log(`Benchmarks are fresh (${hrs}h old < 24h); skipping scan.`);
    return { refreshed: false, ageHours: Number(hrs) };
  }
  console.log("Benchmarks older than 24h (or forced) — downloading the LLMBenchmark.ai export...");
  const res = await fetch(EXPORT_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`LLMBenchmark.ai export HTTP ${res.status}`);
  const body = await res.json();
  if (!body?.dataset) throw new Error("LLMBenchmark.ai export has no dataset; keeping the old snapshot");
  const snap = buildSnapshot(body.dataset, { savedAt: Date.now() });
  writeFileSync(SNAPSHOT_PATH, JSON.stringify(snap), "utf8");
  const categories = Object.keys(snap.byCategory).length;
  console.log(`Updated ladder-snapshot.json (${categories} categories, dataDate=${snap.dataDate}).`);
  return { refreshed: true, dataDate: snap.dataDate, categories };
}

/** Venice's public model list. It needs no key, so the daily job can read it. */
export const VENICE_MODELS_URL = "https://api.venice.ai/api/v1/models";
export const VENICE_LIST_PATH = join(process.cwd(), "apps", "phone", "www", "venice-models.json");

/**
 * Works out the worker's Venice list from the previous one and Venice's live list. An empty live list (Venice
 * unreachable or an odd reply) keeps the previous list, so an outage never empties it. Otherwise the list is
 * Venice's own: new ids are added, and ids Venice no longer lists are reported as retired.
 */
export function reconcileVeniceModels(previous, live) {
  const before = [...new Set(previous.filter((id) => typeof id === "string" && id))];
  const now = [...new Set(live.filter((id) => typeof id === "string" && id))];
  if (now.length === 0) return { models: before, added: [], retired: [] };
  return {
    models: now,
    added: now.filter((id) => !before.includes(id)),
    retired: before.filter((id) => !now.includes(id)),
  };
}

/** Reads Venice's live model list and rewrites the worker list file. Throws when Venice cannot be read. */
export async function refreshVeniceList({
  fetchImpl = fetch,
  path = VENICE_LIST_PATH,
  now = Date.now,
} = {}) {
  let previous = [];
  try {
    previous = JSON.parse(readFileSync(path, "utf8")).models ?? [];
  } catch {
    previous = [];
  }
  const res = await fetchImpl(VENICE_MODELS_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Venice model list HTTP ${res.status}`);
  const body = await res.json();
  const live = Array.isArray(body?.data) ? body.data.map((m) => String(m?.id ?? "")) : [];
  const result = reconcileVeniceModels(previous, live);
  writeFileSync(
    path,
    `${JSON.stringify({ savedAt: now(), ...result }, null, 2)}\n`,
    "utf8",
  );
  return result;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("refresh-benchmarks.mjs")) {
  refreshBenchmarksIfStale({ forceRefresh: force })
    .catch((err) => {
      console.error("Benchmark refresh failed:", err);
      process.exit(1);
    })
    .then(() =>
      refreshVeniceList().then(
        (r) =>
          console.log(
            `Venice worker list: ${r.models.length} models, added ${r.added.length}, retired ${r.retired.length}.`,
          ),
        (err) => console.error(`Venice worker list not refreshed; keeping the old list: ${err.message}`),
      ),
    );
}

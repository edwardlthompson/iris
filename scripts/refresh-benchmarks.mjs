#!/usr/bin/env node
/**
 * Daily benchmark job for Iris.
 * Checks apps/phone/www/ladder-snapshot.json; if missing or older than 24h (or --force), downloads the LLMBenchmark.ai
 * export once and writes the snapshot: every category's cards and its chart geometry (see ladder-build.js). The phone
 * reads that file and never downloads the export itself.
 * Run at host startup and hourly by packages/host. The job skips itself while the snapshot is under 24h old, so a failed
 * download is retried within the hour. No pull request is opened: the host's copy is the one the router reads.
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

/**
 * The record of ids Venice stopped listing: each with the day it was first seen missing. An id stays on the record until
 * Venice lists it again. The run's `retired` list shows only what changed in that run, so it cannot keep the record.
 */
export function mergeRetiredModels(previousRecord, newlyRetired, liveIds, dayIso) {
  const live = new Set(liveIds);
  const kept = previousRecord.filter((r) => typeof r?.id === "string" && !live.has(r.id));
  const known = new Set(kept.map((r) => r.id));
  const added = newlyRetired.filter((id) => !known.has(id)).map((id) => ({ id, retiredOn: dayIso }));
  return [...kept, ...added];
}

/** Reads Venice's live model list and rewrites the worker list file. Throws when Venice cannot be read. */
export async function refreshVeniceList({
  fetchImpl = fetch,
  path = VENICE_LIST_PATH,
  now = Date.now,
} = {}) {
  let previous = [];
  let previousRecord = [];
  try {
    const saved = JSON.parse(readFileSync(path, "utf8"));
    previous = saved.models ?? [];
    previousRecord = Array.isArray(saved.retiredModels) ? saved.retiredModels : [];
  } catch {
    previous = [];
    previousRecord = [];
  }
  const res = await fetchImpl(VENICE_MODELS_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Venice model list HTTP ${res.status}`);
  const body = await res.json();
  const live = Array.isArray(body?.data) ? body.data.map((m) => String(m?.id ?? "")) : [];
  const result = reconcileVeniceModels(previous, live);
  const liveIds = live.filter(Boolean);
  const dayIso = new Date(now()).toISOString().slice(0, 10);
  // An empty answer is an outage, not a list of retirements, so the record is kept as it was.
  const retiredModels =
    liveIds.length > 0 ? mergeRetiredModels(previousRecord, result.retired, liveIds, dayIso) : previousRecord;
  writeFileSync(
    path,
    `${JSON.stringify({ savedAt: now(), ...result, retiredModels }, null, 2)}\n`,
    "utf8",
  );
  return { ...result, retiredModels };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("refresh-benchmarks.mjs")) {
  refreshBenchmarksIfStale({ forceRefresh: force })
    .catch((err) => {
      console.error("Benchmark refresh failed:", err);
      process.exit(1);
    })
    .then(() => {
      // The Venice list is due once a day, so an hourly run does not rewrite it between days.
      if (!force && !veniceListIsDue(veniceSavedAt())) return undefined;
      return refreshVeniceList().then(
        (r) =>
          console.log(
            `Venice worker list: ${r.models.length} models, added ${r.added.length}, retired ${r.retired.length}, on the retired record ${r.retiredModels.length}.`,
          ),
        (err) => console.error(`Venice worker list not refreshed; keeping the old list: ${err.message}`),
      );
    });
}

/** The Venice list is due once a day: an hourly run does not rewrite it between days. */
export function veniceListIsDue(savedAt, now = Date.now()) {
  return typeof savedAt !== "number" || now - savedAt >= MAX_AGE_MS;
}

/** The savedAt of the Venice list on disk, or undefined when there is none yet. */
function veniceSavedAt(path = VENICE_LIST_PATH) {
  try {
    const saved = JSON.parse(readFileSync(path, "utf8"));
    return typeof saved.savedAt === "number" ? saved.savedAt : undefined;
  } catch {
    return undefined;
  }
}

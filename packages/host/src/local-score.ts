/**
 * Recency-aware local model scoring, cache, and manual override (S93-03 / brief S92-03).
 * Pattern adapted from Andyyyy64/whichllm (MIT, commit 540ce02af614418a17daf2ea0637fd2702c5e1ce; see NOTICE).
 */
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { irisHome } from "./iris-home.js";
import { jsonObject, readStateFile } from "./state-file.js";

const DAY_MS = 86_400_000;
const HALF_LIFE_DAYS = 180;

export type LocalScoreEntry = {
  /** Cached recency-aware comparable score (0-100). */
  score: number;
  /** Manual owner override. Always wins over computed or cached scores when finite. */
  override?: number | null;
  /** ISO date or epoch ms when the benchmark or ranking was observed. */
  measuredAt: number;
  /** Source label (e.g. "aa-local", "backrest", "manual"). */
  source?: string;
};

export type LocalScoreMap = Record<string, LocalScoreEntry>;

function scoreCachePath(filePath?: string): string {
  return filePath ?? join(irisHome(), "local-scores.json");
}

function clampScore(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

/**
 * Computes a recency-aware comparable score (0-100).
 * Scores older than the present gently decay toward 85% weight per half-life (180 days) so fresh
 * evaluations break ties over stale numbers. A finite `manualOverride` always wins verbatim.
 */
export function computeLocalScore(input: {
  baseScore: number;
  measuredAt: number;
  now?: number;
  manualOverride?: number | null;
}): number {
  if (typeof input.manualOverride === "number" && Number.isFinite(input.manualOverride)) {
    return clampScore(input.manualOverride);
  }
  const now = input.now ?? Date.now();
  const ageDays = Math.max(0, (now - input.measuredAt) / DAY_MS);
  const decay = 0.85 + 0.15 * Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
  return clampScore(input.baseScore * decay);
}

/** Reads the cached local model score table via `readStateFile` (R-02 fail-closed on corrupt files). */
export function readLocalScoreCache(filePath?: string): LocalScoreMap {
  return readStateFile<LocalScoreMap>(scoreCachePath(filePath), {}, (text) => {
    const raw = jsonObject(text);
    const out: LocalScoreMap = {};
    for (const [id, entry] of Object.entries(raw)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const e = entry as Record<string, unknown>;
      if (typeof e.score !== "number" || !Number.isFinite(e.score)) continue;
      const measuredAt =
        typeof e.measuredAt === "number" && Number.isFinite(e.measuredAt) ? e.measuredAt : 0;
      const override =
        typeof e.override === "number" && Number.isFinite(e.override) ? e.override : null;
      out[id] = {
        score: clampScore(e.score),
        measuredAt,
        ...(override !== null ? { override: clampScore(override) } : {}),
        ...(typeof e.source === "string" ? { source: e.source } : {}),
      };
    }
    return out;
  });
}

/** Atomically writes the cached local model score table to disk. */
export function writeLocalScoreCache(map: LocalScoreMap, filePath?: string): void {
  const path = scoreCachePath(filePath);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(map, null, 2)}\n`, "utf8");
  renameSync(tmp, path);
}

/** Saves or updates a cached recency-aware score, preserving any existing manual override. */
export function saveLocalScore(
  modelId: string,
  entry: Omit<LocalScoreEntry, "override"> & { override?: number | null },
  filePath?: string,
): LocalScoreMap {
  const map = readLocalScoreCache(filePath);
  const existingOverride = map[modelId]?.override;
  const nextOverride =
    entry.override === undefined
      ? existingOverride
      : entry.override === null
        ? null
        : clampScore(entry.override);
  map[modelId] = {
    score: clampScore(entry.score),
    measuredAt: entry.measuredAt,
    ...(typeof nextOverride === "number" ? { override: nextOverride } : {}),
    ...(entry.source ? { source: entry.source } : {}),
  };
  writeLocalScoreCache(map, filePath);
  return map;
}

/** Sets (or clears when null) a manual score override for a local model. Manual override always wins. */
export function setLocalScoreOverride(
  modelId: string,
  overrideScore: number | null,
  filePath?: string,
): LocalScoreMap {
  const map = readLocalScoreCache(filePath);
  const prev = map[modelId];
  if (overrideScore === null) {
    if (prev) {
      delete prev.override;
      writeLocalScoreCache(map, filePath);
    }
    return map;
  }
  const clamped = clampScore(overrideScore);
  map[modelId] = {
    score: prev?.score ?? clamped,
    measuredAt: prev?.measuredAt ?? Date.now(),
    override: clamped,
    source: prev?.source ?? "manual",
  };
  writeLocalScoreCache(map, filePath);
  return map;
}

/** Resolves the effective score for a local model: manual override > cached score > fallback > null. */
export function resolveLocalScore(
  modelId: string,
  cache: LocalScoreMap = readLocalScoreCache(),
  fallbackScore?: number | null,
): number | null {
  const bare = modelId.replace(/^(?:ollama|llamacpp):/, "");
  const entry = cache[modelId] ?? cache[bare];
  if (entry) {
    if (typeof entry.override === "number" && Number.isFinite(entry.override)) {
      return clampScore(entry.override);
    }
    if (Number.isFinite(entry.score)) return clampScore(entry.score);
  }
  if (typeof fallbackScore === "number" && Number.isFinite(fallbackScore)) {
    return clampScore(fallbackScore);
  }
  return null;
}

/** True when a model belongs to a local zero-dollar leg. */
export function isLocalLeg(leg: string): boolean {
  return leg === "ollama" || leg === "llamacpp";
}

export {
  OFFICIAL_GGUF_MAKERS,
  effectiveSharedMemoryGb,
  isAuxiliaryDraftHead,
  isOfficialGgufMaker,
  isUnsupportedLlamaCppArch,
} from "./local-gguf-makers.js";

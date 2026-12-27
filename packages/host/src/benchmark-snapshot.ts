import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Where the benchmark snapshot is. IRIS_LADDER_SNAPSHOT, when it is set, is the only path tried. Otherwise the copies
 * beside the repo are tried. Null means there is no snapshot, so routing has no benchmark data.
 */
export function benchmarkSnapshotPath(): string | null {
  const override = process.env.IRIS_LADDER_SNAPSHOT?.trim();
  if (override) return existsSync(override) ? override : null;
  const candidates = [
    resolve(process.cwd(), "apps", "phone", "www", "ladder-snapshot.json"),
    resolve(process.cwd(), "..", "..", "apps", "phone", "www", "ladder-snapshot.json"),
    fileURLToPath(new URL("../../../apps/phone/www/ladder-snapshot.json", import.meta.url)),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

/**
 * The snapshot the host reads for routing, parsed, for the apps' Model Ladder. Null when there is no file, when it is not JSON,
 * or when it has no category cards. The apps then keep the copy bundled with them.
 */
export function readLadderSnapshot(): Record<string, unknown> | null {
  const path = benchmarkSnapshotPath();
  if (!path) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const cards = (parsed as { byCategory?: unknown }).byCategory;
  if (!cards || typeof cards !== "object") return null;
  return parsed as Record<string, unknown>;
}

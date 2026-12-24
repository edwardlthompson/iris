import { existsSync } from "node:fs";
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

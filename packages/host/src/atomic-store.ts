import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Write JSON atomically via temp file + rename so crashes never leave half-written state (D-017). */
export function atomicWriteJson(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  renameSync(tmp, filePath);
}

/** Read JSON safely with corrupt-file fallback and explicit optional warning callback (D-017). */
export function safeReadJson<T>(
  filePath: string,
  fallback: T,
  onCorrupt?: (err: unknown) => void,
): T {
  if (!existsSync(filePath)) return fallback;
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch (err) {
    onCorrupt?.(err);
    return fallback;
  }
}

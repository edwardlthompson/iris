import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { basename } from "node:path";

/**
 * Rule R-02 (docs/IRIS_RULES.md). A state file that cannot be read, or whose content is not usable, is never treated as
 * empty and then written back: the next save would erase what it held. Its bytes are renamed aside
 * (`<name>.unreadable-<ms>-<hex>`), the failure is logged with that name, and the caller starts from `fallback`. If the
 * bytes cannot be renamed aside either, this throws, so the caller stops before it writes over the file.
 */
export function readStateFile<T>(file: string, fallback: T, parse: (text: string) => T): T {
  if (!existsSync(file)) return fallback;
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    return setAside(file, `could not be read (${reasonOf(err)})`, fallback);
  }
  try {
    return parse(text);
  } catch (err) {
    return setAside(file, `is not usable (${reasonOf(err)})`, fallback);
  }
}

/** Parses JSON and requires an array. Throws when the text is not one. */
export function jsonArray<T>(text: string): T[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error("expected a JSON array");
  return parsed as T[];
}

/** Parses JSON and requires a plain object. Throws when the text is not one. The caller names the shape. */
export function jsonObject<T extends object = Record<string, unknown>>(text: string): T {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("expected a JSON object");
  }
  return parsed as T;
}

function setAside<T>(file: string, why: string, fallback: T): T {
  const kept = `${file}.unreadable-${Date.now()}-${randomBytes(3).toString("hex")}`;
  try {
    renameSync(file, kept);
  } catch (err) {
    throw new Error(
      `[iris] ${basename(file)} ${why}, and it could not be kept aside (${reasonOf(err)}). Nothing was written over it.`,
    );
  }
  console.error(`[iris] ${basename(file)} ${why}; kept as ${kept}`);
  return fallback;
}

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

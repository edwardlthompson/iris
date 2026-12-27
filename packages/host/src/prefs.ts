import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { parseApprovalLevel } from "./approval-ladder.js";
import { DEFAULT_SOURCE_ORDER, isKnownSourceId, type SourceId } from "./route-source.js";
import { parseDisabledTiers, parseTier } from "./tier-shift.js";

const LegOrderSchema = z.array(z.unknown()).transform((items): SourceId[] => {
  const seen = new Set<SourceId>();
  const out: SourceId[] = [];
  for (const item of items) {
    if (isKnownSourceId(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
});

/** Validates a stored/incoming source order with zod; unknown ids drop out and empty means default. */
export function parseLegOrder(raw: unknown): SourceId[] {
  const parsed = LegOrderSchema.safeParse(raw);
  if (!parsed.success || parsed.data.length === 0) return [...DEFAULT_SOURCE_ORDER];
  return parsed.data;
}

export type UiPrefs = {
  preset?: string | undefined;
  model?: string | undefined;
  leg?: string | undefined;
  /** The approval ladder level for command-line legs: turbo, auto, ask or ultra. */
  approval?: string | undefined;
  /** Routing tiers the user switched off (savings, balanced, expensive). Auto never picks a model from one. */
  disabledTiers?: string[] | undefined;
  /** Owner-configured routing source order (S90-02). Empty or omitted falls back to DEFAULT_SOURCE_ORDER. */
  legOrder?: string[] | undefined;
  /** True when Iris picks sources automatically; false when the owner's manual legOrder applies (S91-03). */
  legOrderAuto?: boolean | undefined;
  /** Keep going until the repo's check passes (goal mode, A-028). Off unless the owner turns it on. */
  goal?: boolean | undefined;
  /** Commit each file set a passing check covered (A-055). Off unless the owner turns it on. */
  autoCommit?: boolean | undefined;
  /** Use a model's fast variant where the model list has one (A-098). Off unless the owner turns it on. */
  fast?: boolean | undefined;
};

const MODES = new Set(["auto", "manual", "savings", "balanced", "expensive"]);

/** The default file is in the Iris home: IRIS_HOME when it is set, else ~/.iris. */
function prefsFile(file?: string): string {
  return file ?? join(process.env.IRIS_HOME || join(homedir(), ".iris"), "ui-prefs.json");
}

/** Reads the saved prefs. A missing or unreadable file reads as none, so a read never fails. Writes use readPrefsStrict. */
export async function readPrefs(file?: string): Promise<UiPrefs> {
  try {
    return await readPrefsStrict(file);
  } catch {
    return {};
  }
}

/**
 * Reads the saved prefs. A missing file is none. A file that exists but cannot be read or parsed throws, so the caller
 * can refuse to overwrite it.
 */
export async function readPrefsStrict(file?: string): Promise<UiPrefs> {
  let text: string;
  try {
    text = await readFile(prefsFile(file), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw new Error(`ui-prefs.json cannot be read (${(err as Error).message}).`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("ui-prefs.json is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("ui-prefs.json does not hold a settings object.");
  }
  return parsed as UiPrefs;
}

/**
 * Merges a device change into the host's saved prefs. The new file is written beside the old one and then renamed over
 * it, so a crash never leaves a half-written file. An unreadable file is never overwritten: its error goes back to the
 * caller, and the file is left as it was.
 */
export async function savePrefs(patch: UiPrefs, file?: string): Promise<UiPrefs> {
  const path = prefsFile(file);
  const current = await readPrefsStrict(path);
  const next: UiPrefs = { ...current };
  if (patch.preset && MODES.has(patch.preset)) next.preset = patch.preset;
  else if (patch.preset && parseTier(patch.preset))
    next.preset = parseTier(patch.preset) ?? undefined;
  if (patch.model && typeof patch.model === "string") next.model = patch.model;
  if (patch.leg && typeof patch.leg === "string") next.leg = patch.leg;
  const level = parseApprovalLevel(patch.approval);
  if (level) next.approval = level;
  // The whole list is replaced, so re-checking a tier removes it. An empty list turns every tier back on.
  if (Array.isArray(patch.disabledTiers))
    next.disabledTiers = parseDisabledTiers(patch.disabledTiers);
  if (Array.isArray(patch.legOrder)) {
    const cleaned = LegOrderSchema.safeParse(patch.legOrder);
    if (cleaned.success && cleaned.data.length > 0) next.legOrder = cleaned.data;
    else delete next.legOrder;
  }
  if (typeof patch.legOrderAuto === "boolean") next.legOrderAuto = patch.legOrderAuto;
  if (typeof patch.goal === "boolean") next.goal = patch.goal;
  if (typeof patch.autoCommit === "boolean") next.autoCommit = patch.autoCommit;
  if (typeof patch.fast === "boolean") next.fast = patch.fast;
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(next), "utf8");
    await rename(temp, path);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
  return next;
}

/** Resets legOrder back to the default order while preserving every other preference (fail-closed on unreadable file). */
export async function resetLegOrder(file?: string): Promise<UiPrefs> {
  return savePrefs({ legOrder: [] }, file);
}

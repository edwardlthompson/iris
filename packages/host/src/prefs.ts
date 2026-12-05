import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseApprovalLevel } from "./approval-ladder.js";
import { parseDisabledTiers } from "./tier-shift.js";

export type UiPrefs = {
  preset?: string | undefined;
  model?: string | undefined;
  leg?: string | undefined;
  /** The approval ladder level for command-line legs: turbo, auto, ask or ultra. */
  approval?: string | undefined;
  /** Routing tiers the user switched off (savings, balanced, performance, max). Auto never picks a model from one. */
  disabledTiers?: string[] | undefined;
};

const MODES = new Set(["auto", "manual", "savings", "balanced", "performance", "max"]);

function prefsFile(file = join(homedir(), ".iris", "ui-prefs.json")): string {
  return file;
}

export async function readPrefs(file?: string): Promise<UiPrefs> {
  try {
    const parsed = JSON.parse(await readFile(file ?? prefsFile(), "utf8")) as UiPrefs;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Merge a device change into the one host copy every phone reads. */
export async function savePrefs(patch: UiPrefs, file?: string): Promise<UiPrefs> {
  const path = file ?? prefsFile();
  const current = await readPrefs(path);
  const next: UiPrefs = { ...current };
  if (patch.preset && MODES.has(patch.preset)) next.preset = patch.preset;
  if (patch.model && typeof patch.model === "string") next.model = patch.model;
  if (patch.leg && typeof patch.leg === "string") next.leg = patch.leg;
  const level = parseApprovalLevel(patch.approval);
  if (level) next.approval = level;
  // The whole list is replaced, so re-checking a tier removes it. An empty list turns every tier back on.
  if (Array.isArray(patch.disabledTiers))
    next.disabledTiers = parseDisabledTiers(patch.disabledTiers);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(next), "utf8");
  return next;
}

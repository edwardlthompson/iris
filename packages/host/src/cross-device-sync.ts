import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";

export interface SyncedWorkspaceState {
  activeTab?: string;
  activeBotId?: string;
  drafts: Record<string, string>;
  filters: Record<string, string>;
  themePreset?: string;
  updatedAt: number;
}

function syncFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "sync-state.json");
}

export function getSyncedState(): SyncedWorkspaceState {
  return safeReadJson<SyncedWorkspaceState>(syncFile(), {
    drafts: {},
    filters: {},
    updatedAt: 0,
  });
}

/** Merge a cross-device UI state patch (drafts, filters, active bot/tab, theme) atomically (D-005). */
export function patchSyncedState(patch: Partial<SyncedWorkspaceState>): SyncedWorkspaceState {
  const cur = getSyncedState();
  const next: SyncedWorkspaceState = {
    ...cur,
    ...(patch.activeTab !== undefined ? { activeTab: patch.activeTab } : {}),
    ...(patch.activeBotId !== undefined ? { activeBotId: patch.activeBotId } : {}),
    ...(patch.themePreset !== undefined ? { themePreset: patch.themePreset } : {}),
    drafts: { ...cur.drafts, ...(patch.drafts || {}) },
    filters: { ...cur.filters, ...(patch.filters || {}) },
    updatedAt: Date.now(),
  };
  atomicWriteJson(syncFile(), next);
  return next;
}

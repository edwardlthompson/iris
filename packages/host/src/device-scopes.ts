import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";

export type DeviceRole = "bot_guest" | "viewer" | "approver" | "executor" | "admin";

export interface DeviceScopeEntry {
  deviceId: string;
  label: string;
  role: DeviceRole;
  /** Optional bot ID allowlist (enforced when `role === "bot_guest"`). */
  allowedBotIds?: string[] | undefined;
  updatedAt: number;
}

const BOT_GUEST_MSGS = new Set([
  "status",
  "bots_list",
  "bot_thread",
  "bot_run",
  "bot_stop",
  "document_get",
  "stt_cleanup",
  "read_mark",
  "ping",
  "kitchen_state_get",
  "kitchen_budget_set",
  "kitchen_price_ingest",
  "kitchen_grocery_add",
  "kitchen_grocery_toggle",
  "kitchen_grocery_remove",
  "kitchen_grocery_clear",
  "kitchen_pantry_add",
  "kitchen_pantry_remove",
  "kitchen_barcode_lookup",
  "kitchen_recipe_save",
  "kitchen_recipe_delete",
  "kitchen_recipe_import_url",
  "kitchen_timer_alert",
]);

const ADMIN_MSGS = new Set([
  "save_leg_key",
  "logout_leg",
  "leg_disconnect",
  "leg_connect",
  "host_restart",
  "device_scope_set",
  "device_disconnect",
  "device_remove",
  "pair_code_new",
  "pair_invite_create",
  "pair_invite_revoke",
  "pair_decide",
  "devices_list",
  "backup_restore",
]);
const EXEC_MSGS = new Set([
  "shell_exec",
  "code_interpreter_run",
  "bot_node_action",
  "home_assistant_call",
  "mqtt_publish",
]);
const APPROVAL_MSGS = new Set(["approve", "deny", "bot_approve", "schedule_run_now"]);

function scopesFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "device-scopes.json");
}

export function listDeviceScopes(): DeviceScopeEntry[] {
  return safeReadJson<DeviceScopeEntry[]>(scopesFile(), []);
}

export function getDeviceScope(deviceId: string): DeviceScopeEntry | undefined {
  return listDeviceScopes().find((d) => d.deviceId === deviceId);
}

export function isBotGuest(deviceId: string): boolean {
  return getDeviceScope(deviceId)?.role === "bot_guest";
}

/** True only when a device was explicitly granted `role: "admin"` in `device-scopes.json`. */
export function isExplicitAdmin(deviceId: string): boolean {
  return getDeviceScope(deviceId)?.role === "admin";
}

/** Remove any stored scope entry when a device is permanently unpaired. */
export function removeDeviceScope(deviceId: string): DeviceScopeEntry[] {
  const list = listDeviceScopes().filter((d) => d.deviceId !== deviceId);
  atomicWriteJson(scopesFile(), list);
  return list;
}

export function setDeviceScope(
  deviceId: string,
  role: DeviceRole,
  label?: string,
  allowedBotIds?: string[],
): DeviceScopeEntry[] {
  const list = listDeviceScopes().filter((d) => d.deviceId !== deviceId);
  const cleanBots = Array.isArray(allowedBotIds)
    ? [...new Set(allowedBotIds.map((s) => String(s).trim()).filter(Boolean))].slice(0, 20)
    : undefined;
  const entry: DeviceScopeEntry = {
    deviceId,
    label: (label || deviceId).slice(0, 60),
    role,
    updatedAt: Date.now(),
    ...(cleanBots && cleanBots.length ? { allowedBotIds: cleanBots } : {}),
  };
  list.push(entry);
  atomicWriteJson(scopesFile(), list);
  return list;
}

/** Check whether a paired device role is allowed to execute a control-plane message type (D-003). */
export function canDevicePerform(deviceId: string, msgType: string): boolean {
  const entry = getDeviceScope(deviceId);
  // Existing paired devices without an explicit entry default to admin for compatibility.
  const role: DeviceRole = entry?.role ?? "admin";
  if (role === "admin") return true;
  if (role === "bot_guest") return BOT_GUEST_MSGS.has(msgType);
  if (ADMIN_MSGS.has(msgType)) return false;
  if (role === "executor") return true;
  if (EXEC_MSGS.has(msgType)) return false;
  if (role === "approver") return true;
  return !APPROVAL_MSGS.has(msgType);
}

/** Check whether a paired device may access a specific bot (enforces `allowedBotIds` for `bot_guest`). */
export function canDeviceAccessBot(deviceId: string, botId: string): boolean {
  const entry = getDeviceScope(deviceId);
  if (!entry || entry.role !== "bot_guest") return true;
  const allowed = entry.allowedBotIds ?? [];
  return allowed.includes(String(botId || ""));
}

/** Filter a bots list down to only bots the device is permitted to see. */
export function filterBotsForDevice<T extends { id: string }>(deviceId: string, bots: T[]): T[] {
  const entry = getDeviceScope(deviceId);
  if (!entry || entry.role !== "bot_guest") return bots;
  const allowed = new Set(entry.allowedBotIds ?? []);
  return bots.filter((b) => allowed.has(b.id));
}

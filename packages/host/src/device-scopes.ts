import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";

export type DeviceRole = "viewer" | "approver" | "executor" | "admin";

export interface DeviceScopeEntry {
  deviceId: string;
  label: string;
  role: DeviceRole;
  updatedAt: number;
}

const ADMIN_MSGS = new Set([
  "save_leg_key",
  "logout_leg",
  "leg_disconnect",
  "leg_connect",
  "host_restart",
  "device_scope_set",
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

export function setDeviceScope(
  deviceId: string,
  role: DeviceRole,
  label?: string,
): DeviceScopeEntry[] {
  const list = listDeviceScopes().filter((d) => d.deviceId !== deviceId);
  list.push({
    deviceId,
    label: (label || deviceId).slice(0, 60),
    role,
    updatedAt: Date.now(),
  });
  atomicWriteJson(scopesFile(), list);
  return list;
}

/** Check whether a paired device role is allowed to execute a control-plane message type (D-003). */
export function canDevicePerform(deviceId: string, msgType: string): boolean {
  const entry = listDeviceScopes().find((d) => d.deviceId === deviceId);
  // Existing paired devices without an explicit entry default to admin for compatibility.
  const role: DeviceRole = entry?.role ?? "admin";
  if (role === "admin") return true;
  if (ADMIN_MSGS.has(msgType)) return false;
  if (role === "executor") return true;
  if (EXEC_MSGS.has(msgType)) return false;
  if (role === "approver") return true;
  return !APPROVAL_MSGS.has(msgType);
}

/**
 * Snooze and mute for the alerts the phones get (GAP-09, decision PK-1).
 *
 * The schedule controls snooze and mute each schedule. When the owner applies them to every schedule (`schedule_snooze`
 * and `schedule_mute` with no id), the same state holds back the CI-finished alerts too. A control aimed at one
 * schedule does not reach the alerts. The state lives in `alert-gate.json` under the Iris home.
 */
import { join } from "node:path";
import { atomicWriteJson } from "./atomic-store.js";
import { irisHome } from "./iris-home.js";
import { readStateFile } from "./state-file.js";

export type AlertGate = {
  /** Epoch milliseconds. Alerts are held back until then. 0 means not snoozed. */
  snoozedUntil: number;
  /** True while the owner has muted every schedule. */
  muted: boolean;
};

export const OPEN_GATE: AlertGate = { snoozedUntil: 0, muted: false };

export function alertGateFile(): string {
  return join(irisHome(), "alert-gate.json");
}

/** Reads the gate. A missing or damaged file reads as open, and the file is left as it is. */
export function readAlertGate(file: string = alertGateFile()): AlertGate {
  return readStateFile(file, OPEN_GATE, parseAlertGate);
}

export function parseAlertGate(text: string): AlertGate {
  const raw = JSON.parse(text) as Partial<AlertGate>;
  const snoozedUntil =
    typeof raw.snoozedUntil === "number" &&
    Number.isFinite(raw.snoozedUntil) &&
    raw.snoozedUntil > 0
      ? raw.snoozedUntil
      : 0;
  return { snoozedUntil, muted: raw.muted === true };
}

/** True when an alert may be sent at `now`. */
export function alertGateAllows(gate: AlertGate, now: number): boolean {
  return !gate.muted && gate.snoozedUntil <= now;
}

/** Sets the snooze end (0 clears it). Keeps the mute as it is. */
export function setAlertSnooze(until: number, file: string = alertGateFile()): AlertGate {
  const next: AlertGate = { ...readAlertGate(file), snoozedUntil: until > 0 ? until : 0 };
  atomicWriteJson(file, next);
  return next;
}

/** Sets the mute. Keeps the snooze as it is. */
export function setAlertMuted(muted: boolean, file: string = alertGateFile()): AlertGate {
  const next: AlertGate = { ...readAlertGate(file), muted };
  atomicWriteJson(file, next);
  return next;
}

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  captureAllowed,
  checkConsent,
  CONSENT_TTL_MS,
  type MeetingConsent,
} from "./meeting-consent.js";

/**
 * Where meeting consents are kept (GAP-08). One record per meeting; the newest give replaces an older one for the same
 * meeting. The file is read and written here only. A corrupt file is reported and never overwritten, so a bad write
 * cannot erase the consents the owner gave.
 */

/** The most consents kept. The oldest is dropped first, so the list stays small. */
export const CONSENT_CAP = 20;

export function meetingConsentFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "meeting-consents.json");
}

function isConsent(value: unknown): value is MeetingConsent {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.meetingId === "string" &&
    typeof v.title === "string" &&
    typeof v.acknowledgedAt === "number" &&
    v.everyoneNotified === true &&
    v.scope === "local"
  );
}

/** The saved consents. A file that is not a list throws, so a caller never overwrites it with an empty list. */
export function loadConsents(file: string): MeetingConsent[] {
  if (!existsSync(file)) return [];
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) throw new Error("meeting-consents.json is not a list.");
  return parsed.filter(isConsent);
}

function saveConsents(file: string, list: MeetingConsent[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

export type GiveResult =
  | { ok: true; consent: MeetingConsent; allowed: { ok: boolean; reason: string } }
  | { ok: false; error: string };

/** Records a consent the owner has just given. It is refused unless the record is valid and everyone was told. */
export function giveConsent(file: string, input: unknown, now: number): GiveResult {
  const checked = checkConsent(input, now);
  if (!checked.ok) return { ok: false, error: checked.error };
  let list: MeetingConsent[];
  try {
    list = loadConsents(file);
  } catch {
    return {
      ok: false,
      error: "meeting-consents.json could not be read, so nothing was recorded.",
    };
  }
  const kept = list.filter((c) => c.meetingId !== checked.consent.meetingId);
  const next = [...kept, checked.consent].slice(-CONSENT_CAP);
  saveConsents(file, next);
  return { ok: true, consent: checked.consent, allowed: captureAllowed(checked.consent, now) };
}

/** The consent on record for one meeting, and whether a capture may start now. */
export function consentStatus(
  file: string,
  meetingId: string,
  now: number,
): { consent: MeetingConsent | null; allowed: { ok: boolean; reason: string } } {
  const list = loadConsents(file);
  const consent = list.find((c) => c.meetingId === meetingId) ?? null;
  return { consent, allowed: captureAllowed(consent, now) };
}

/** Withdraws the consent for one meeting. Returns false when none was on record. */
export function revokeConsent(file: string, meetingId: string): boolean {
  const list = loadConsents(file);
  const kept = list.filter((c) => c.meetingId !== meetingId);
  if (kept.length === list.length) return false;
  saveConsents(file, kept);
  return true;
}

/** A consent older than the 24-hour window is still on file, but it no longer allows a capture. */
export function consentExpired(consent: MeetingConsent, now: number): boolean {
  return now - consent.acknowledgedAt >= CONSENT_TTL_MS;
}

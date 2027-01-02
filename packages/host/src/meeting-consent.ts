/**
 * Meeting audio consent (GAP-08). Capturing a meeting needs a consent record first: the owner confirms that everyone in
 * the meeting knows, and the audio stays on this machine. A consent covers one meeting for 24 hours. Raw audio is deleted
 * once its transcript is written, unless the owner chose to keep it. If the transcript was not written, the audio stays,
 * so the transcript can be tried again. The phone recorder is not part of this module; it needs a device test.
 */
import { existsSync, rmSync } from "node:fs";

export const CONSENT_TTL_MS = 24 * 60 * 60 * 1000;
const MEETING_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;

export type MeetingConsent = {
  meetingId: string;
  title: string;
  acknowledgedAt: number;
  everyoneNotified: boolean;
  keepAudio: boolean;
  scope: "local";
};

/** The consent record, or the reason it is not valid. A record with a future time or no confirmation is refused. */
export function checkConsent(
  input: unknown,
  now: number,
): { ok: true; consent: MeetingConsent } | { ok: false; error: string } {
  if (!input || typeof input !== "object")
    return { ok: false, error: "A consent record is needed." };
  const c = input as Record<string, unknown>;
  if (typeof c.meetingId !== "string" || !MEETING_ID.test(c.meetingId)) {
    return { ok: false, error: "The meeting needs an id of lowercase letters, digits and dashes." };
  }
  if (typeof c.title !== "string" || !c.title.trim() || c.title.length > 120) {
    return { ok: false, error: "The meeting needs a title of 1 to 120 characters." };
  }
  if (typeof c.acknowledgedAt !== "number" || !Number.isFinite(c.acknowledgedAt)) {
    return { ok: false, error: "The consent needs the time it was given." };
  }
  if (c.acknowledgedAt > now) return { ok: false, error: "The consent time is in the future." };
  if (c.everyoneNotified !== true) {
    return { ok: false, error: "Confirm that everyone in the meeting knows before recording." };
  }
  if (c.scope !== "local") return { ok: false, error: "Meeting audio stays on this machine." };
  return {
    ok: true,
    consent: {
      meetingId: c.meetingId,
      title: c.title.trim(),
      acknowledgedAt: c.acknowledgedAt,
      everyoneNotified: true,
      keepAudio: c.keepAudio === true,
      scope: "local",
    },
  };
}

/** Whether a capture may start now, and the reason either way. */
export function captureAllowed(
  consent: MeetingConsent | null,
  now: number,
): { ok: boolean; reason: string } {
  if (!consent) return { ok: false, reason: "No consent is on record for this meeting." };
  if (!consent.everyoneNotified)
    return { ok: false, reason: "Everyone in the meeting has to be told first." };
  if (consent.scope !== "local")
    return { ok: false, reason: "Meeting audio stays on this machine." };
  if (now - consent.acknowledgedAt >= CONSENT_TTL_MS) {
    return { ok: false, reason: "The consent is more than 24 hours old. Confirm again." };
  }
  return { ok: true, reason: "Consent is current." };
}

/**
 * What happens to the raw audio after a capture. It is deleted only when the transcript was written and the owner did
 * not choose to keep it; otherwise it stays, so nothing is lost before the transcript exists.
 */
export function audioDisposition(
  consent: MeetingConsent,
  transcriptWritten: boolean,
): "delete" | "keep" {
  return transcriptWritten && !consent.keepAudio ? "delete" : "keep";
}

/** Applies the disposition to a file. A missing file is not an error: it is already gone. */
export function disposeAudio(path: string, disposition: "delete" | "keep"): boolean {
  if (disposition === "keep") return false;
  if (!existsSync(path)) return false;
  rmSync(path, { force: true });
  return true;
}

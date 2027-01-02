import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  audioDisposition,
  captureAllowed,
  checkConsent,
  CONSENT_TTL_MS,
  disposeAudio,
  type MeetingConsent,
} from "./meeting-consent.js";

const NOW = 1_000_000_000_000;

const good = {
  meetingId: "weekly-sync",
  title: "Weekly sync",
  acknowledgedAt: NOW - 60_000,
  everyoneNotified: true,
  scope: "local",
};

function consent(extra: Partial<MeetingConsent> = {}): MeetingConsent {
  const parsed = checkConsent(good, NOW);
  if (!parsed.ok) throw new Error(parsed.error);
  return { ...parsed.consent, ...extra };
}

describe("checkConsent", () => {
  it("accepts a confirmed, local consent", () => {
    const res = checkConsent(good, NOW);
    expect(res).toEqual({ ok: true, consent: { ...good, keepAudio: false } });
  });

  it("refuses a consent where not everyone was told, or the audio may leave the machine", () => {
    expect(checkConsent({ ...good, everyoneNotified: false }, NOW)).toMatchObject({ ok: false });
    expect(checkConsent({ ...good, everyoneNotified: "yes" }, NOW)).toMatchObject({ ok: false });
    expect(checkConsent({ ...good, scope: "cloud" }, NOW)).toEqual({
      ok: false,
      error: "Meeting audio stays on this machine.",
    });
  });

  it("refuses a bad meeting id, a bad title, and a time in the future", () => {
    expect(checkConsent({ ...good, meetingId: "../up" }, NOW)).toMatchObject({ ok: false });
    expect(checkConsent({ ...good, title: "  " }, NOW)).toMatchObject({ ok: false });
    expect(checkConsent({ ...good, acknowledgedAt: NOW + 1 }, NOW)).toEqual({
      ok: false,
      error: "The consent time is in the future.",
    });
    expect(checkConsent(null, NOW)).toEqual({ ok: false, error: "A consent record is needed." });
  });
});

describe("captureAllowed", () => {
  it("allows a capture with a current consent, and refuses with no consent", () => {
    expect(captureAllowed(consent(), NOW)).toEqual({ ok: true, reason: "Consent is current." });
    expect(captureAllowed(null, NOW).ok).toBe(false);
  });

  it("lapses after 24 hours, so a new meeting needs a new confirmation", () => {
    const old = consent({ acknowledgedAt: NOW - CONSENT_TTL_MS });
    expect(captureAllowed(old, NOW).reason).toMatch(/24 hours/);
    expect(captureAllowed(consent({ acknowledgedAt: NOW - CONSENT_TTL_MS + 1 }), NOW).ok).toBe(
      true,
    );
  });
});

describe("audio disposition", () => {
  it("deletes raw audio only after the transcript is written, and keeps it otherwise", () => {
    expect(audioDisposition(consent(), true)).toBe("delete");
    expect(audioDisposition(consent(), false)).toBe("keep");
    expect(audioDisposition(consent({ keepAudio: true }), true)).toBe("keep");
  });
});

describe("disposeAudio", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "meeting-audio-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("removes the file on delete, and leaves it on keep", () => {
    const file = join(dir, "meeting.wav");
    writeFileSync(file, "audio");
    expect(disposeAudio(file, "keep")).toBe(false);
    expect(existsSync(file)).toBe(true);
    expect(disposeAudio(file, "delete")).toBe(true);
    expect(existsSync(file)).toBe(false);
  });

  it("treats a file that is already gone as done", () => {
    expect(disposeAudio(join(dir, "missing.wav"), "delete")).toBe(false);
  });
});

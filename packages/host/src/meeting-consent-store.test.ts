import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CONSENT_TTL_MS } from "./meeting-consent.js";
import {
  CONSENT_CAP,
  consentExpired,
  consentStatus,
  giveConsent,
  loadConsents,
  revokeConsent,
} from "./meeting-consent-store.js";

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-consent-"));
  file = join(dir, "meeting-consents.json");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const NOW = 1_000_000_000;
const give = (meetingId: string, over: Record<string, unknown> = {}) =>
  giveConsent(
    file,
    {
      meetingId,
      title: "Sprint review",
      acknowledgedAt: NOW,
      everyoneNotified: true,
      scope: "local",
      ...over,
    },
    NOW,
  );

describe("giveConsent (GAP-08)", () => {
  it("records a valid consent, and says a capture is allowed now", () => {
    const res = give("standup-1");
    expect(res).toMatchObject({ ok: true, allowed: { ok: true } });
    expect(loadConsents(file)).toHaveLength(1);
  });

  it("refuses a consent that does not confirm everyone was told, and records nothing", () => {
    const res = give("standup-1", { everyoneNotified: false });
    expect(res).toEqual({ ok: false, error: expect.stringMatching(/everyone/) });
    expect(loadConsents(file)).toHaveLength(0);
  });

  it("refuses audio that would leave this machine", () => {
    const res = give("standup-1", { scope: "cloud" });
    expect(res).toMatchObject({ ok: false });
  });

  it("replaces an older consent for the same meeting, and keeps one record per meeting", () => {
    give("standup-1", { title: "first" });
    give("standup-1", { title: "second" });
    const list = loadConsents(file);
    expect(list).toHaveLength(1);
    expect(list[0]?.title).toBe("second");
  });

  it("does not overwrite a corrupt file, and records nothing", () => {
    writeFileSync(file, "{ broken", "utf8");
    const res = give("standup-1");
    expect(res).toMatchObject({ ok: false });
    expect(readFileSync(file, "utf8")).toBe("{ broken");
  });

  it("keeps at most the cap, and drops the oldest first", () => {
    for (let i = 0; i < CONSENT_CAP + 3; i++) give(`m-${i}`);
    const ids = loadConsents(file).map((c) => c.meetingId);
    expect(ids).toHaveLength(CONSENT_CAP);
    expect(ids[0]).toBe("m-3");
    expect(ids.at(-1)).toBe(`m-${CONSENT_CAP + 2}`);
  });
});

describe("consentStatus and expiry", () => {
  it("allows a capture within 24 hours of the consent, and not after", () => {
    give("standup-1");
    expect(consentStatus(file, "standup-1", NOW + CONSENT_TTL_MS - 1).allowed.ok).toBe(true);
    const late = consentStatus(file, "standup-1", NOW + CONSENT_TTL_MS);
    expect(late.allowed).toEqual({
      ok: false,
      reason: expect.stringMatching(/more than 24 hours/),
    });
  });

  it("says no consent is on record for an unknown meeting", () => {
    const res = consentStatus(file, "never", NOW);
    expect(res.consent).toBeNull();
    expect(res.allowed.ok).toBe(false);
  });

  it("marks a consent expired only once the window has passed", () => {
    give("standup-1");
    const [consent] = loadConsents(file);
    expect(consent && consentExpired(consent, NOW + 1)).toBe(false);
    expect(consent && consentExpired(consent, NOW + CONSENT_TTL_MS)).toBe(true);
  });
});

describe("revokeConsent", () => {
  it("withdraws a consent, and reports when there was none", () => {
    give("standup-1");
    expect(revokeConsent(file, "standup-1")).toBe(true);
    expect(loadConsents(file)).toHaveLength(0);
    expect(revokeConsent(file, "standup-1")).toBe(false);
  });
});

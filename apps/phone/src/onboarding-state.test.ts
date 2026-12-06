import { describe, expect, it } from "vitest";
import {
  notificationHint,
  onboardingState,
  permissionsComplete,
  unrestrictedHint,
} from "../www/onboarding-state.js";
import { singleFlight } from "../www/single-flight.js";

const none = { notifications: false, unrestricted: false };
const notifyOnly = { notifications: true, unrestricted: false };
const all = { notifications: true, unrestricted: true };

describe("onboardingState", () => {
  it("shows the sheet on first pairing when permissions are missing", () => {
    expect(onboardingState(none, { done: false })).toEqual({ show: true, markDone: false });
  });

  it("records onboarding as done and stays quiet when everything is already allowed", () => {
    expect(onboardingState(all, { done: false })).toEqual({ show: false, markDone: true });
  });

  it("does not reopen an unfinished-but-recorded onboarding on its own", () => {
    expect(onboardingState(notifyOnly, { done: true })).toEqual({ show: false, markDone: false });
  });

  it("always opens from Settings, even when done and complete", () => {
    expect(onboardingState(all, { done: true, force: true })).toEqual({
      show: true,
      markDone: false,
    });
  });
});

describe("permissionsComplete", () => {
  it("needs both permissions", () => {
    expect(permissionsComplete(notifyOnly)).toBe(false);
    expect(permissionsComplete(all)).toBe(true);
    expect(permissionsComplete(undefined)).toBe(false);
  });
});

describe("notificationHint", () => {
  it("points to app settings after an Allow that did not stick", () => {
    expect(notificationHint(none, { tried: true })).toMatch(/app settings/);
  });

  it("keeps the normal hint before any attempt", () => {
    expect(notificationHint(none, { tried: false })).not.toMatch(/app settings/);
  });

  it("drops the warning once notifications are allowed", () => {
    expect(notificationHint({ notifications: true }, { tried: true })).not.toMatch(/app settings/);
  });
});

describe("unrestrictedHint", () => {
  it("warns that the overnight link may die when still restricted after a try", () => {
    expect(unrestrictedHint(notifyOnly, { tried: true })).toMatch(/Unrestricted/);
    expect(unrestrictedHint(notifyOnly, { tried: true })).toMatch(/overnight/);
  });

  it("says the background link needs Unrestricted before the first try", () => {
    expect(unrestrictedHint(none, { tried: false })).toMatch(/Required/);
  });

  it("confirms Disconnect is the stop when Unrestricted is on", () => {
    expect(unrestrictedHint(all, { tried: true })).toMatch(/until you Disconnect/);
  });
});

describe("singleFlight", () => {
  it("runs the function once for overlapping calls and shares the result", async () => {
    let runs = 0;
    const once = singleFlight(async (x: number) => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 5));
      return x * 2;
    });
    const [a, b] = await Promise.all([once(3), once(3)]);
    expect(a).toBe(6);
    expect(b).toBe(6);
    expect(runs).toBe(1);
  });

  it("runs again once the previous call has settled", async () => {
    let runs = 0;
    const once = singleFlight(async () => {
      runs += 1;
      return runs;
    });
    await once();
    await once();
    expect(runs).toBe(2);
  });

  it("clears the in-flight state even when the call fails", async () => {
    let runs = 0;
    const once = singleFlight(async () => {
      runs += 1;
      if (runs === 1) throw new Error("boom");
      return "ok";
    });
    await expect(once()).rejects.toThrow("boom");
    await expect(once()).resolves.toBe("ok");
  });
});

import { describe, expect, it } from "vitest";
import {
  antigravityAtLeast,
  atLeast,
  isPlanModeId,
  refusesRemoteSignInAndPlan,
} from "./remote-guard.js";

describe("atLeast", () => {
  it("compares dotted versions part by part", () => {
    expect(atLeast("1.5.29", [1, 5, 29])).toBe(true);
    expect(atLeast("1.5.28", [1, 5, 29])).toBe(false);
    expect(atLeast("1.6.0", [1, 5, 29])).toBe(true);
    expect(atLeast("2.0.0", [1, 5, 29])).toBe(true);
    expect(atLeast("1.4.99", [1, 5, 29])).toBe(false);
  });

  it("counts a missing part as zero and ignores a build suffix", () => {
    expect(atLeast("1.5", [1, 5, 0])).toBe(true);
    expect(atLeast("1.5.29-beta.2", [1, 5, 29])).toBe(true);
    expect(atLeast("unknown", [1, 5, 29])).toBe(false);
  });
});

describe("refusesRemoteSignInAndPlan", () => {
  it("is true for Antigravity 1.5.29 and newer", () => {
    expect(refusesRemoteSignInAndPlan({ name: "antigravity", version: "1.5.29" })).toBe(true);
    expect(refusesRemoteSignInAndPlan({ name: "Antigravity CLI", version: "1.6.0" })).toBe(true);
  });

  it("is false for older Antigravity, other agents, and an unknown agent", () => {
    expect(refusesRemoteSignInAndPlan({ name: "antigravity", version: "1.5.28" })).toBe(false);
    expect(refusesRemoteSignInAndPlan({ name: "cursor", version: "9.0.0" })).toBe(false);
    expect(refusesRemoteSignInAndPlan(null)).toBe(false);
    expect(refusesRemoteSignInAndPlan(undefined)).toBe(false);
  });
});

describe("isPlanModeId", () => {
  it("recognises a plan mode and not other modes", () => {
    expect(isPlanModeId("plan")).toBe(true);
    expect(isPlanModeId("Plan")).toBe(true);
    expect(isPlanModeId("default")).toBe(false);
    expect(isPlanModeId("planning-free")).toBe(false);
  });
});

describe("antigravityAtLeast", () => {
  it("is true for Antigravity at or above the floor, and false below it or for another agent", () => {
    expect(antigravityAtLeast({ name: "antigravity", version: "1.5.30" }, [1, 5, 30])).toBe(true);
    expect(antigravityAtLeast({ name: "antigravity", version: "1.5.29" }, [1, 5, 30])).toBe(false);
    expect(antigravityAtLeast({ name: "cursor", version: "9.0.0" }, [1, 5, 30])).toBe(false);
    expect(antigravityAtLeast(null, [1, 5, 30])).toBe(false);
  });
});

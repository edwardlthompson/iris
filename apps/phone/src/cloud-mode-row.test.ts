import { describe, expect, it } from "vitest";
import {
  cloudBannerText,
  cloudModeHint,
  cloudModeRowValue,
  unreachableAction,
} from "../www/cloud-mode-model.js";

describe("cloud mode Settings row", () => {
  it("reads the live mode label, and a missing or unknown value reads Local", () => {
    expect(cloudModeRowValue("local")).toBe("Local");
    expect(cloudModeRowValue("cloud")).toBe("Cloud");
    expect(cloudModeRowValue("auto")).toBe("Auto");
    expect(cloudModeRowValue("bogus")).toBe("Local");
    expect(cloudModeRowValue(undefined)).toBe("Local");
  });
});

describe("Auto falls back to cloud when host is unreachable (#70)", () => {
  it("the hint and banner describe the Cloud fallback when unreachable", () => {
    expect(cloudModeHint("auto")).toMatch(/falls back to Cloud when unreachable/i);
    expect(cloudBannerText("auto")).toMatch(/Cloud fallback ready/i);
    expect(cloudBannerText("auto", true)).toMatch(/routing via Cloud/i);
    expect(unreachableAction("auto")).toBe("cloud");
  });
});

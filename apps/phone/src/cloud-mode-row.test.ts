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

describe("Auto does not claim a cloud route it does not have", () => {
  it("the hint and banner say the cloud switch is not built, and an unreachable host makes sends wait", () => {
    expect(cloudModeHint("auto")).not.toMatch(/switches to cloud on its own/i);
    expect(cloudModeHint("auto")).toMatch(/not built yet/);
    expect(cloudBannerText("auto")).not.toMatch(/uses cloud agents/i);
    expect(cloudBannerText("auto")).toMatch(/not built yet/);
    expect(unreachableAction("auto")).toBe("wait");
  });
});

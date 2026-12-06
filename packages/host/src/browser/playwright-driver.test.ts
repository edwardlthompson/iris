import { describe, expect, it } from "vitest";
import { findBrowserPath } from "./playwright-driver.js";

describe("findBrowserPath", () => {
  it("uses IRIS_BROWSER_PATH when it is set, without looking further", () => {
    expect(findBrowserPath({ IRIS_BROWSER_PATH: "D:/tools/chrome.exe" }, () => false)).toBe(
      "D:/tools/chrome.exe",
    );
  });

  it("finds an installed Edge or Chrome, and reports none when neither is installed", () => {
    const edge = "C:/Program Files/Microsoft/Edge/Application/msedge.exe";
    expect(findBrowserPath({}, (p) => p === edge)).toBe(edge);
    expect(findBrowserPath({}, () => false)).toBeNull();
  });

  it("looks in the per-user Chrome folder before the system folders", () => {
    const user = "C:/Users/me/AppData/Local/Google/Chrome/Application/chrome.exe";
    const system = "C:/Program Files/Google/Chrome/Application/chrome.exe";
    expect(
      findBrowserPath(
        { LOCALAPPDATA: "C:/Users/me/AppData/Local" },
        (p) => p === user || p === system,
      ),
    ).toBe(user);
  });
});

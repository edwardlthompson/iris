import { describe, expect, it } from "vitest";
import {
  commitShaIn,
  liveUiOrigins,
  newerLiveOrigin,
  pickNewerUi,
  publicUiOrigin,
  uiPage,
  uiVersionIn,
} from "../www/live-ui.js";

describe("live phone UI", () => {
  it("reads the UI number from app-version.js", () => {
    expect(uiVersionIn("export const UI_VERSION = 185;\n")).toBe(185);
    expect(uiVersionIn("no version")).toBeNull();
  });

  it("tries the computer on this USB link, then the saved host", () => {
    expect(liveUiOrigins("ws://192.168.1.20:7842")).toEqual([
      "http://127.0.0.1:8787",
      "http://192.168.1.20:8787",
    ]);
    expect(liveUiOrigins("ws://127.0.0.1:7842")).toEqual(["http://127.0.0.1:8787"]);
  });

  it("picks a live UI only when its number is newer", () => {
    const found = [
      { origin: "http://127.0.0.1:8787", ui: 183 },
      { origin: "http://192.168.1.20:8787", ui: 186 },
    ];
    expect(pickNewerUi(183, found)).toBe("http://192.168.1.20:8787");
    expect(pickNewerUi(186, found)).toBeNull();
  });

  it("uses one published commit, and opens that copy at index.html", () => {
    const sha = "ab".repeat(20);
    expect(commitShaIn(JSON.stringify({ sha }))).toBe(sha);
    expect(commitShaIn("{}")).toBeNull();
    expect(publicUiOrigin("main")).toBeNull();
    const origin = publicUiOrigin(sha);
    expect(origin).toBe(`https://cdn.jsdelivr.net/gh/edwardlthompson/iris@${sha}/apps/phone/www`);
    expect(uiPage(origin)).toBe(`${origin}/index.html`);
    expect(uiPage("http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787/");
  });

  it("keeps the computer when it is ahead, and the published copy when the computer is down", async () => {
    const sha = "cd".repeat(20);
    const published = `https://cdn.jsdelivr.net/gh/edwardlthompson/iris@${sha}/apps/phone/www`;
    const computerAhead = async (url) => {
      if (String(url).startsWith("http://127.0.0.1:8787")) return "export const UI_VERSION = 190;";
      if (String(url).includes("api.github.com")) return JSON.stringify({ sha });
      if (String(url).includes("cdn.jsdelivr.net")) return "export const UI_VERSION = 188;";
      throw new Error(url);
    };
    expect(await newerLiveOrigin(186, "ws://127.0.0.1:7842", computerAhead)).toBe(
      "http://127.0.0.1:8787",
    );
    const computerSame = async (url) => {
      if (String(url).startsWith("http://127.0.0.1:8787")) return "export const UI_VERSION = 186;";
      throw new Error(String(url));
    };
    expect(await newerLiveOrigin(186, "ws://127.0.0.1:7842", computerSame)).toBe(
      "http://127.0.0.1:8787",
    );
    const computerDown = async (url) => {
      if (String(url).includes("8787")) throw new Error("down");
      if (String(url).includes("api.github.com")) return JSON.stringify({ sha });
      if (String(url).includes("cdn.jsdelivr.net")) return "export const UI_VERSION = 190;";
      throw new Error(url);
    };
    expect(await newerLiveOrigin(186, "ws://192.168.1.20:7842", computerDown)).toBe(published);
    expect(await newerLiveOrigin(190, "ws://127.0.0.1:7842", computerDown)).toBeNull();
  });
});

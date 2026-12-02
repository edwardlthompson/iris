import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  DOWNLOAD_PREFIX,
  checkDue,
  compareVersions,
  donateNote,
  parseVersion,
  pickAsset,
  platformOf,
  releaseUpdate,
  shouldOffer,
  trustedAsset,
} from "../www/update-model.js";

const dl = (tag: string, name: string) => ({
  name,
  size: 1000,
  browser_download_url: `${DOWNLOAD_PREFIX}${tag}/${name}`,
});

const release = (tag: string, assets: object[] = [], extra: object = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/edwardlthompson/iris/releases/tag/${tag}`,
  draft: false,
  prerelease: false,
  assets,
  ...extra,
});

describe("versions", () => {
  it("reads tags with or without a v", () => {
    expect(parseVersion("v0.5.0")).toEqual([0, 5, 0]);
    expect(parseVersion("1.12.3-beta")).toEqual([1, 12, 3]);
    expect(parseVersion("latest")).toBeNull();
  });

  it("compares numerically, not as text", () => {
    expect(compareVersions("v0.10.0", "0.9.9")).toBeGreaterThan(0);
    expect(compareVersions("0.5.0", "v0.5.0")).toBe(0);
    expect(compareVersions("0.4.9", "0.5.0")).toBeLessThan(0);
    expect(compareVersions("junk", "0.5.0")).toBe(0);
  });
});

describe("platformOf", () => {
  it("tells the Android app, the desktop app and a browser apart", () => {
    expect(platformOf({ capacitor: true })).toBe("android");
    expect(
      platformOf({ tauri: true, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }),
    ).toBe("windows");
    expect(platformOf({ tauri: true, userAgent: "Mozilla/5.0 (X11; Linux x86_64)" })).toBe("linux");
    expect(platformOf({})).toBe("web");
  });
});

describe("assets", () => {
  const assets = [
    dl("v0.6.0", "sbom.cyclonedx.json"),
    dl("v0.6.0", "iris-unsigned.apk"),
    dl("v0.6.0", "iris-0.6.0.apk"),
    dl("v0.6.0", "Iris_0.6.0_x64-setup.exe"),
    dl("v0.6.0", "Iris_0.6.0_amd64.AppImage"),
  ];

  it("picks the installer for each platform and skips unsigned builds", () => {
    expect(pickAsset(assets, "android")?.name).toBe("iris-0.6.0.apk");
    expect(pickAsset(assets, "windows")?.name).toBe("Iris_0.6.0_x64-setup.exe");
    expect(pickAsset(assets, "linux")?.name).toBe("Iris_0.6.0_amd64.AppImage");
    expect(pickAsset(assets, "web")).toBeNull();
  });

  it("trusts only this repo's release downloads", () => {
    expect(trustedAsset(`${DOWNLOAD_PREFIX}v0.6.0/iris.apk`, "iris.apk")).toBe(true);
    expect(trustedAsset("https://evil.example/iris.apk", "iris.apk")).toBe(false);
    expect(trustedAsset(`${DOWNLOAD_PREFIX}v0.6.0/other.apk`, "iris.apk")).toBe(false);
    expect(trustedAsset(`${DOWNLOAD_PREFIX}v0.6.0/a b.apk`, "a b.apk")).toBe(false);
    expect(
      pickAsset(
        [{ name: "iris.apk", browser_download_url: "https://evil.example/iris.apk" }],
        "android",
      ),
    ).toBeNull();
  });
});

describe("releaseUpdate", () => {
  it("offers a newer release with its installer", () => {
    const update = releaseUpdate(
      release("v0.6.0", [dl("v0.6.0", "iris-0.6.0.apk")]),
      "0.5.0",
      "android",
    );
    expect(update).toEqual({
      version: "0.6.0",
      page: "https://github.com/edwardlthompson/iris/releases/tag/v0.6.0",
      asset: { name: "iris-0.6.0.apk", url: `${DOWNLOAD_PREFIX}v0.6.0/iris-0.6.0.apk`, size: 1000 },
    });
  });

  it("still offers the release page when there is no installer for this device", () => {
    expect(releaseUpdate(release("v0.6.0"), "0.5.0", "windows")?.asset).toBeNull();
  });

  it("stays quiet for the same or an older version, drafts and pre-releases", () => {
    expect(releaseUpdate(release("v0.5.0"), "0.5.0", "android")).toBeNull();
    expect(releaseUpdate(release("v0.4.0"), "0.5.0", "android")).toBeNull();
    expect(
      releaseUpdate(release("v0.6.0", [], { prerelease: true }), "0.5.0", "android"),
    ).toBeNull();
    expect(releaseUpdate(release("v0.6.0", [], { draft: true }), "0.5.0", "android")).toBeNull();
    expect(releaseUpdate(null, "0.5.0", "android")).toBeNull();
  });

  it("never links to a page outside this repo's releases", () => {
    const update = releaseUpdate(
      release("v0.6.0", [], { html_url: "https://evil.example/" }),
      "0.5.0",
      "web",
    );
    expect(update?.page).toBe("https://github.com/edwardlthompson/iris/releases");
  });
});

describe("timing", () => {
  const t0 = 1_800_000_000_000;

  it("is due with no check yet, after 24 hours, or when the clock went back", () => {
    expect(checkDue(null, t0)).toBe(true);
    expect(checkDue(String(t0), t0 + DAY_MS - 1)).toBe(false);
    expect(checkDue(String(t0), t0 + DAY_MS)).toBe(true);
    expect(checkDue(String(t0), t0 - 1)).toBe(true);
  });

  it("Later silences that version for 24 hours, and never a newer one", () => {
    const update = { version: "0.6.0", page: "", asset: null };
    const snooze = { version: "0.6.0", at: t0 };
    expect(shouldOffer(update, null, t0)).toBe(true);
    expect(shouldOffer(update, snooze, t0 + 1000)).toBe(false);
    expect(shouldOffer(update, snooze, t0 + DAY_MS)).toBe(true);
    expect(shouldOffer({ ...update, version: "0.6.1" }, snooze, t0 + 1000)).toBe(true);
    expect(shouldOffer(null, null, t0)).toBe(false);
  });
});

describe("donateNote", () => {
  it("stays quiet on a fresh install and records the version", () => {
    expect(donateNote({ current: "0.5.0" })).toEqual({ show: false, record: "0.5.0" });
  });

  it("shows once after an update, then never again for that version", () => {
    expect(donateNote({ current: "0.6.0", seen: "0.5.0" })).toEqual({
      show: true,
      record: "0.6.0",
    });
    expect(donateNote({ current: "0.6.0", seen: "0.6.0" })).toEqual({ show: false, record: "" });
  });

  it("shows after the in-app updater installed this version, or on a set-up device from an older build", () => {
    expect(donateNote({ current: "0.6.0", installing: "0.6.0" }).show).toBe(true);
    expect(donateNote({ current: "0.6.0", paired: true }).show).toBe(true);
  });

  it("does not show after a downgrade", () => {
    expect(donateNote({ current: "0.5.0", seen: "0.6.0" })).toEqual({
      show: false,
      record: "0.5.0",
    });
  });
});

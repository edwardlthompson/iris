import { afterEach, describe, expect, it } from "vitest";
import { nodeActionMatches, nodePlatformId, nodePlatformInfo } from "../www/node-platform.js";

const globals = globalThis as unknown as {
  Capacitor?: unknown;
  __TAURI_INTERNALS__?: unknown;
};

function capacitor(methods: Record<string, unknown> = {}) {
  globals.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { IrisLink: { status: async () => ({ running: true }), ...methods } },
  };
}

describe("node platform routing", () => {
  afterEach(() => {
    delete globals.Capacitor;
    delete globals.__TAURI_INTERNALS__;
  });

  it("is browser when no native plugin exists", () => {
    expect(nodePlatformId()).toBe("browser");
  });

  it("is android when Capacitor is present without Tauri internals", () => {
    capacitor();
    expect(nodePlatformId()).toBe("android");
  });

  it("is desktop when Tauri internals are present, even if the plugin proxies every method", () => {
    capacitor();
    globals.__TAURI_INTERNALS__ = { invoke: () => Promise.resolve() };
    expect(nodePlatformId()).toBe("desktop");
  });

  it("reports operability per shell", async () => {
    expect(await nodePlatformInfo()).toEqual({ platform: "browser", operable: false });
    capacitor({ isRemotelyOperable: async () => ({ operable: true, platform: "android" }) });
    expect(await nodePlatformInfo()).toEqual({ platform: "android", operable: true });
  });

  it("reads desktop operability from the shim", async () => {
    globals.__TAURI_INTERNALS__ = { invoke: () => Promise.resolve() };
    capacitor({ isRemotelyOperable: async () => ({ operable: true, platform: "desktop" }) });
    expect(await nodePlatformInfo()).toEqual({ platform: "desktop", operable: true });
  });

  it("targets only the named shell; unset and any are broadcasts", () => {
    capacitor();
    globals.__TAURI_INTERNALS__ = { invoke: () => Promise.resolve() };
    expect(nodeActionMatches("desktop")).toBe(true);
    expect(nodeActionMatches("android")).toBe(false);
    expect(nodeActionMatches(undefined)).toBe(true);
    expect(nodeActionMatches("any")).toBe(true);
  });
});

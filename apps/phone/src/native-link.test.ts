import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeDesktopWindow,
  ensureNativeLink,
  focusDesktopWindow,
  isDesktopOperable,
  nativeUrls,
  pairedRungs,
  startNativeLink,
} from "../www/native-link.js";

/** Installs a fake Android plugin, as the Capacitor bridge does in the Android app. */
function fakePlugin(status: { running: boolean } = { running: false }) {
  const start = vi.fn(async () => undefined);
  const stat = vi.fn(async () => status);
  (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
    Plugins: { IrisLink: { start, status: stat } },
  };
  return { start, stat };
}

describe("the native service is handed the gist (Sprint 26, row 22)", () => {
  afterEach(() => {
    delete (globalThis as unknown as { Capacitor?: unknown }).Capacitor;
  });

  it("starts with the urls, the token and the gist ID", async () => {
    const { start } = fakePlugin();
    const rungs = [{ rung: "cf-tunnel", ws: "wss://a.example/x" }];
    expect(await startNativeLink(rungs, "tok", "0123456789abcdef0123456789abcdef")).toBe(true);
    expect(start).toHaveBeenCalledWith({
      urls: ["wss://a.example/x"],
      token: "tok",
      gist: "0123456789abcdef0123456789abcdef",
    });
  });

  it("passes an empty gist when none is known yet", async () => {
    const { start } = fakePlugin();
    await startNativeLink([{ rung: "lan", ws: "ws://10.0.0.7:7842" }], "tok");
    expect(start).toHaveBeenCalledWith({ urls: ["ws://10.0.0.7:7842"], token: "tok", gist: "" });
  });

  it("starts a stopped service with the gist too", async () => {
    const { start } = fakePlugin({ running: false });
    await ensureNativeLink([{ rung: "lan", ws: "ws://10.0.0.7:7842" }], "tok", "abc");
    expect(start).toHaveBeenCalledWith({ urls: ["ws://10.0.0.7:7842"], token: "tok", gist: "abc" });
  });

  it("leaves a running service alone, so a return to the app keeps its socket", async () => {
    const { start } = fakePlugin({ running: true });
    await ensureNativeLink([{ rung: "lan", ws: "ws://10.0.0.7:7842" }], "tok", "abc");
    expect(start).not.toHaveBeenCalled();
  });
});

describe("pairedRungs", () => {
  it("returns the host's rungs when the paired message carries them", () => {
    const rungs = [
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "cf-tunnel", ws: "wss://a.example/x" },
    ];
    expect(pairedRungs({ type: "paired", rungs })).toEqual(rungs);
  });

  it("returns null when there is no usable list, so the saved ladder is kept", () => {
    expect(pairedRungs({ type: "paired" })).toBeNull();
    expect(pairedRungs({ type: "paired", rungs: [] })).toBeNull();
    expect(pairedRungs({ type: "paired", rungs: [{ ws: "http://nope" }, null] })).toBeNull();
  });
});

describe("nativeUrls (Sprint 26, row 19)", () => {
  it("tries LAN first, then the Cloudflare tunnel, then loopback", () => {
    const urls = nativeUrls([
      { rung: "loopback", ws: "ws://127.0.0.1:7842" },
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "cf-tunnel", ws: "wss://a.example/x" },
    ]);
    expect(urls).toEqual(["ws://10.0.0.7:7842", "wss://a.example/x", "ws://127.0.0.1:7842"]);
  });

  it("keeps the custom tunnel after the Cloudflare tunnel", () => {
    const urls = nativeUrls([
      { rung: "custom-tunnel", ws: "wss://b.example/iris" },
      { rung: "cf-tunnel", ws: "wss://a.example/x" },
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
    ]);
    expect(urls).toEqual(["ws://10.0.0.7:7842", "wss://a.example/x", "wss://b.example/iris"]);
  });

  it("orders tunnel, then LAN, then loopback, and drops 172.31.*", () => {
    const urls = nativeUrls([
      { rung: "lan", ws: "ws://127.0.0.1:7842" },
      { rung: "lan", ws: "ws://172.31.128.1:7842" },
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "tunnel", ws: "wss://a.example/x" },
    ]);
    expect(urls).toEqual(["ws://10.0.0.7:7842", "wss://a.example/x", "ws://127.0.0.1:7842"]);
  });
});

describe("desktop remote control (agent focus / active window)", () => {
  afterEach(() => {
    delete (globalThis as unknown as { Capacitor?: unknown }).Capacitor;
  });

  it("reports the desktop shell as remotely operable via isRemotelyOperable", async () => {
    (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        IrisLink: {
          isRemotelyOperable: vi.fn(async () => ({ operable: true, platform: "desktop" })),
        },
      },
    };
    expect(await isDesktopOperable()).toBe(true);
  });

  it("returns false when the plugin lacks isRemotelyOperable", async () => {
    (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { IrisLink: {} },
    };
    expect(await isDesktopOperable()).toBe(false);
  });

  it("calls focusWindow on the desktop shim and reports success", async () => {
    const focusWindow = vi.fn(async () => undefined);
    (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { IrisLink: { focusWindow } },
    };
    expect(await focusDesktopWindow()).toBe(true);
    expect(focusWindow).toHaveBeenCalled();
  });

  it("reads the active window title without a screenshot", async () => {
    (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { IrisLink: { activeWindow: vi.fn(async () => "Iris — app.phone") } },
    };
    expect(await activeDesktopWindow()).toBe("Iris — app.phone");
  });

  it("returns '' when no shell exposes an active window", async () => {
    expect(await activeDesktopWindow()).toBe("");
  });
});

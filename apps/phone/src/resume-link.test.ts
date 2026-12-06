import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ensureNativeLink,
  isNativeLinkRunning,
  startNativeLink,
  stopNativeLink,
} from "../www/native-link.js";

const boot = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "www", "boot.js"),
  "utf8",
);
const host = globalThis as unknown as { Capacitor?: unknown };
const rungs = [{ rung: "lan", ws: "ws://10.0.0.7:7842" }];

type Status = { running: boolean; connected?: boolean; url?: string };

/** Installs a fake IrisLink plugin, as the Android app's Capacitor bridge would. */
function setPlugin(status: Status, start = vi.fn(async () => undefined)) {
  const plugin = {
    status: vi.fn(async () => ({ connected: false, url: "", ...status })),
    start,
  };
  host.Capacitor = { isNativePlatform: () => true, Plugins: { IrisLink: plugin } };
  return plugin;
}

/** The body of the function named `name` (plain or async), found by matching braces. Empty when none. */
function functionBody(source: string, name: string): string {
  const head = new RegExp(`function\\s+${name}\\s*\\([^)]*\\)\\s*\\{`).exec(source);
  if (!head) return "";
  const start = head.index + head[0].length;
  let depth = 1;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(start, i);
  }
  return "";
}

afterEach(async () => {
  delete host.Capacitor;
  await stopNativeLink();
});

describe("ensureNativeLink", () => {
  it("does nothing outside the Android app", async () => {
    await expect(ensureNativeLink(rungs, "token")).resolves.toBe(false);
  });

  it("does nothing without a token", async () => {
    const plugin = setPlugin({ running: false });
    await expect(ensureNativeLink(rungs, "")).resolves.toBe(false);
    expect(plugin.status).not.toHaveBeenCalled();
  });

  it("starts the service when it is not running", async () => {
    const plugin = setPlugin({ running: false });
    await expect(ensureNativeLink(rungs, "token")).resolves.toBe(true);
    expect(plugin.start).toHaveBeenCalledWith({
      urls: ["ws://10.0.0.7:7842"],
      token: "token",
      gist: "",
    });
    expect(isNativeLinkRunning()).toBe(true);
  });

  it("leaves a running service alone, so a return to the app does not restart a live socket", async () => {
    const plugin = setPlugin({ running: true, connected: true, url: "ws://10.0.0.7:7842" });
    await expect(ensureNativeLink(rungs, "token")).resolves.toBe(true);
    expect(plugin.start).not.toHaveBeenCalled();
    expect(isNativeLinkRunning()).toBe(true);
  });

  it("trusts the native status over its own flag when the service has ended", async () => {
    setPlugin({ running: false });
    await startNativeLink(rungs, "token");
    expect(isNativeLinkRunning()).toBe(true);

    const ended = setPlugin({ running: false });
    await expect(ensureNativeLink(rungs, "token")).resolves.toBe(true);
    expect(ended.start).toHaveBeenCalledTimes(1);
  });

  it("reports false and starts nothing when the status cannot be read", async () => {
    const plugin = setPlugin({ running: false });
    plugin.status.mockRejectedValueOnce(new Error("no plugin"));
    await expect(ensureNativeLink(rungs, "token")).resolves.toBe(false);
    expect(plugin.start).not.toHaveBeenCalled();
  });

  it("clears the flag when the start is refused", async () => {
    setPlugin(
      { running: false },
      vi.fn(async () => {
        throw new Error("refused");
      }),
    );
    await expect(ensureNativeLink(rungs, "token")).resolves.toBe(false);
    expect(isNativeLinkRunning()).toBe(false);
  });
});

describe("the page checks the native link when the app comes back", () => {
  it("imports ensureNativeLink from the native link module", () => {
    expect(boot).toMatch(/import \{[^}]*\bensureNativeLink\b[^}]*\} from "\.\/native-link\.js"/);
  });

  it("asks for the native service to be running on return, with the saved rungs and the gist", () => {
    expect(functionBody(boot, "reconnectNow")).toMatch(
      /ensureNativeLink\(savedRungs\(\), token, savedGist\(\)\)/,
    );
  });

  it("awaits shade Disconnect before auto-login so a walk cannot restore the token", () => {
    expect(boot).toMatch(
      /Auto-login:[\s\S]*?if \(await applyShadeDisconnectIfNeeded\(\)\) return;/,
    );
    expect(boot).not.toMatch(/void applyShadeDisconnectIfNeeded\(\);/);
  });

  it("keeps the pair path free of awaits", () => {
    expect(functionBody(boot, "applyPaired")).not.toMatch(/\bawait\b/);
  });
});

describe("the reconnect walk starts from the rung that worked last", () => {
  it("imports walkFromLastGood", () => {
    expect(boot).toMatch(/import \{ walkFromLastGood \} from "\.\/rung-walk\.js";/);
  });

  it("orders the walk from the last good rung", () => {
    expect(functionBody(boot, "walkRungs")).toMatch(/walkFromLastGood\(/);
  });

  it("asks the sealed gist for the current address once the saved rungs have all failed (Sprint 26, row 22)", () => {
    expect(functionBody(boot, "walkRungs")).toMatch(/tryGistAddress\(code, token\)/);
  });
});

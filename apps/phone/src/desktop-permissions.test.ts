import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  KEEP_AWAKE_KEY,
  SOUNDS_KEY,
  WINDOWS_NOTIFICATION_SETTINGS,
  showDesktopPermissions,
  keepAwakeOn,
  notificationOptions,
  notificationState,
  permissionRows,
  permissionsSheetHtml,
  setKeepAwake,
  setSounds,
  showDesktopPermissions,
  soundsOn,
} from "../www/desktop-permissions.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const g = globalThis as unknown as { document?: unknown; Notification?: unknown };

/** A stand-in for localStorage that keeps values in a map. */
function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

/** Storage that throws on every call, like a blocked site-data store. */
const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

afterEach(() => {
  delete g.document;
  delete g.Notification;
});

describe("the notification row says what the permission is", () => {
  it("reads granted as allowed, with nothing to tap", () => {
    expect(notificationState("granted")).toEqual({ act: null, hint: "Allowed" });
  });

  it("reads default as not asked yet, and offers a tap to allow", () => {
    expect(notificationState("default")).toEqual({
      act: "allow",
      hint: "Not asked yet. Tap to allow",
    });
  });

  it("reads denied as blocked, with a tap that opens the Windows settings", () => {
    expect(notificationState("denied")).toEqual({
      act: "unblock",
      hint: "Blocked. Tap to open Windows settings",
    });
  });

  it("reads a window without notifications as not available", () => {
    expect(notificationState(undefined)).toEqual({
      act: null,
      hint: "Not available in this window",
    });
  });
});

describe("keep awake and sounds stay on until someone turns them off", () => {
  it("is on with nothing stored", () => {
    expect(keepAwakeOn(memory())).toBe(true);
    expect(soundsOn(memory())).toBe(true);
  });

  it("turns off and back on, each under its own key", () => {
    const store = memory();
    setKeepAwake(false, store);
    setSounds(false, store);
    expect(keepAwakeOn(store)).toBe(false);
    expect(soundsOn(store)).toBe(false);
    setKeepAwake(true, store);
    expect(keepAwakeOn(store)).toBe(true);
    expect(soundsOn(store)).toBe(false);
  });

  it("uses the iris keys", () => {
    expect(KEEP_AWAKE_KEY).toBe("iris.keepAwake");
    expect(SOUNDS_KEY).toBe("iris.sounds");
  });

  it("reads as on, and does not throw, when storage is blocked", () => {
    expect(keepAwakeOn(blocked)).toBe(true);
    expect(soundsOn(blocked)).toBe(true);
    expect(() => setSounds(false, blocked)).not.toThrow();
  });
});

describe("notifications follow the Sounds setting", () => {
  it("keeps the chime when sounds are on", () => {
    expect(notificationOptions({ body: "Done" }, memory()).silent).toBe(false);
  });

  it("silences the notification when sounds are off", () => {
    expect(notificationOptions({ body: "Done" }, memory({ [SOUNDS_KEY]: "off" })).silent).toBe(
      true,
    );
  });

  it("keeps the body and tag it was given", () => {
    expect(notificationOptions({ body: "Done", tag: "iris-turn" }, memory())).toMatchObject({
      body: "Done",
      tag: "iris-turn",
    });
  });
});

describe("the Permissions sheet lists the three controls", () => {
  it("lists notifications, keep awake and sounds, in that order", () => {
    const rows = permissionRows({ permission: "granted", keepAwake: true, sounds: true });
    expect(rows.map((r) => r.label)).toEqual(["Notifications", "Keep awake", "Sounds"]);
  });

  it("makes notifications tappable only before the permission is asked", () => {
    expect(permissionRows({ permission: "default", keepAwake: true, sounds: true })[0].act).toBe(
      "allow",
    );
    expect(
      permissionRows({ permission: "granted", keepAwake: true, sounds: true })[0].act,
    ).toBeNull();
  });

  it("makes a blocked Notifications row tappable, so the Windows path can open", () => {
    expect(permissionRows({ permission: "denied", keepAwake: true, sounds: true })[0].act).toBe(
      "unblock",
    );
  });

  it("keeps every hint under 40 characters", () => {
    for (const permission of ["granted", "denied", "default", undefined]) {
      for (const row of permissionRows({ permission, keepAwake: false, sounds: false })) {
        expect(row.hint.length).toBeLessThan(40);
      }
    }
  });

  it("renders the rows in the settings layout, with a tick on each one that is on", () => {
    const html = permissionsSheetHtml(
      permissionRows({ permission: "granted", keepAwake: true, sounds: false }),
    );
    expect(html).toMatch(/class="opt setRow"/);
    expect(html).toMatch(/Keep awake ✓/);
    expect(html).not.toMatch(/Sounds ✓/);
    expect(html).toMatch(/data-close/);
  });
});

describe("taps on the sheet change the setting and repaint it", () => {
  // The #sheet element: openSheet fills it, and a tap arrives through its onclick.
  function fakeSheet() {
    const el: { innerHTML: string; onclick?: (ev: unknown) => void } = { innerHTML: "" };
    g.document = { getElementById: (id: string) => (id === "sheet" ? el : null) };
    return el;
  }
  const tap = (el: { onclick?: (ev: unknown) => void }, act: string | null, close = false) =>
    el.onclick?.({
      target: {
        closest: () => ({
          dataset: { act },
          hasAttribute: (name: string) => close && name === "data-close",
        }),
      },
    });

  it("turns keep awake off, tells the wake lock, and repaints the tick away", () => {
    const el = fakeSheet();
    const store = memory();
    const onKeepAwake = vi.fn();
    const openSheet = vi.fn((html: string) => {
      el.innerHTML = html;
    });
    showDesktopPermissions({ openSheet, closeSheet: vi.fn(), onKeepAwake, storage: store });
    expect(openSheet).toHaveBeenCalledOnce();
    expect(el.innerHTML).toMatch(/Keep awake ✓/);
    tap(el, "awake");
    expect(onKeepAwake).toHaveBeenCalledWith(false);
    expect(keepAwakeOn(store)).toBe(false);
    expect(el.innerHTML).not.toMatch(/Keep awake ✓/);
  });

  it("closes the sheet on Close", () => {
    const el = fakeSheet();
    const closeSheet = vi.fn();
    showDesktopPermissions({
      openSheet: (html: string) => (el.innerHTML = html),
      closeSheet,
      storage: memory(),
    });
    tap(el, null, true);
    expect(closeSheet).toHaveBeenCalledOnce();
  });

  it("asks for notification permission on Allow, then shows the answer", async () => {
    const el = fakeSheet();
    const notification = {
      permission: "default",
      requestPermission: async () => {
        notification.permission = "granted";
        return "granted";
      },
    };
    g.Notification = notification;
    showDesktopPermissions({
      openSheet: (html: string) => (el.innerHTML = html),
      closeSheet: vi.fn(),
      storage: memory(),
    });
    expect(el.innerHTML).toMatch(/Not asked yet/);
    tap(el, "allow");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(el.innerHTML).toMatch(/Allowed/);
  });
});

describe("boot.js wires the row and the sound setting, and nothing else", () => {
  const boot = readFileSync(join(www, "boot.js"), "utf8");

  it("opens the sheet from the settings row on desktop only", () => {
    expect(boot).toMatch(/isDesktop\(\)[\s\S]{0,120}showDesktopPermissions/);
  });

  it("passes every turn notification through the Sounds setting", () => {
    expect(boot).toMatch(/notificationOptions\(\{\s*body/);
  });
});

describe("the blocked Notifications row opens Windows notification settings", () => {
  function fakeSheet() {
    const el: { innerHTML: string; onclick?: (ev: unknown) => void } = { innerHTML: "" };
    g.document = { getElementById: (id: string) => (id === "sheet" ? el : null) };
    return el;
  }
  const tap = (el: { onclick?: (ev: unknown) => void }, act: string) =>
    el.onclick?.({
      target: { closest: () => ({ dataset: { act }, hasAttribute: () => false }) },
    });

  afterEach(() => {
    g.document = undefined;
    g.Notification = undefined;
  });

  it("calls the unblock handler, and does not ask for permission again", () => {
    const el = fakeSheet();
    const onUnblock = vi.fn();
    const requestPermission = vi.fn();
    g.Notification = { permission: "denied", requestPermission };
    showDesktopPermissions({
      openSheet: (html: string) => {
        el.innerHTML = html;
      },
      closeSheet: vi.fn(),
      onUnblock,
      storage: memory(),
    });
    tap(el, "unblock");
    expect(onUnblock).toHaveBeenCalledTimes(1);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("names the Windows page it opens", () => {
    expect(WINDOWS_NOTIFICATION_SETTINGS).toBe("ms-settings:notifications");
  });
});

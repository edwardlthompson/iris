import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION, LATEST_RELEASE_API, RELEASES_URL, VENMO_URL } from "../www/app-version.js";
import { DAY_MS, DOWNLOAD_PREFIX } from "../www/update-model.js";
import {
  KEYS,
  createUpdateChecker,
  fetchLatestRelease,
  installUpdate,
  openExternal,
} from "../www/update-check.js";

function memoryStorage(init: Record<string, string> = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

const newer = "v99.0.0";
const apk = { name: "iris-99.0.0.apk", url: `${DOWNLOAD_PREFIX}${newer}/iris-99.0.0.apk`, size: 1 };
const latest = (tag = newer) => ({
  tag_name: tag,
  html_url: `${RELEASES_URL}/tag/${tag}`,
  assets: [{ name: apk.name, browser_download_url: apk.url, size: 1 }],
});
const okFetch = (body: unknown) =>
  vi.fn(async () => ({ ok: true, json: async () => body }) as unknown as Response);

afterEach(() => vi.useRealTimers());

describe("fetchLatestRelease", () => {
  it("asks the GitHub latest-release API", async () => {
    const fetchImpl = okFetch(latest());
    expect(await fetchLatestRelease(fetchImpl)).toMatchObject({ tag_name: newer });
    expect(fetchImpl.mock.calls[0][0]).toBe(LATEST_RELEASE_API);
    expect(LATEST_RELEASE_API).toBe(
      "https://api.github.com/repos/edwardlthompson/iris/releases/latest",
    );
  });

  it("stays silent on errors, bad status and no network", async () => {
    expect(await fetchLatestRelease(vi.fn(async () => ({ ok: false }) as Response))).toBeNull();
    expect(
      await fetchLatestRelease(vi.fn(async () => Promise.reject(new Error("offline")))),
    ).toBeNull();
    expect(await fetchLatestRelease(null as unknown as typeof fetch)).toBeNull();
  });
});

describe("createUpdateChecker", () => {
  it("offers a newer release on launch and records the check time", async () => {
    const storage = memoryStorage();
    const onUpdate = vi.fn();
    const checker = createUpdateChecker({
      storage,
      fetchImpl: okFetch(latest()),
      now: () => 5,
      platform: "android",
      onUpdate,
    });
    const update = await checker.check();
    expect(update?.version).toBe("99.0.0");
    expect(onUpdate).toHaveBeenCalledWith(update);
    expect(storage.getItem(KEYS.lastCheck)).toBe("5");
  });

  it("says nothing when this build is current", async () => {
    const onUpdate = vi.fn();
    const checker = createUpdateChecker({
      storage: memoryStorage(),
      fetchImpl: okFetch(latest(`v${APP_VERSION}`)),
      platform: "android",
      onUpdate,
    });
    expect(await checker.check()).toBeNull();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("checks again only once 24 hours have passed", async () => {
    let t = 1_000;
    const fetchImpl = okFetch(latest());
    const checker = createUpdateChecker({
      storage: memoryStorage(),
      fetchImpl,
      now: () => t,
      platform: "web",
    });
    await checker.check();
    t += DAY_MS - 1;
    await checker.checkIfDue();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t += 1;
    await checker.checkIfDue();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("checks at launch, then hourly ticks catch the 24-hour mark, and so does a return to the app", async () => {
    vi.useFakeTimers();
    let t = 0;
    const fetchImpl = okFetch(latest());
    const listeners: Record<string, () => void> = {};
    const doc = {
      visibilityState: "visible",
      addEventListener: (ev: string, fn: () => void) => (listeners[ev] = fn),
    };
    const checker = createUpdateChecker({
      storage: memoryStorage(),
      fetchImpl,
      now: () => t,
      platform: "web",
    });
    checker.start(doc as unknown as Document);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t = DAY_MS;
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    t = 2 * DAY_MS;
    listeners.visibilitychange();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("Later keeps the prompt away for that version, and a manual check still returns it", async () => {
    const storage = memoryStorage();
    const onUpdate = vi.fn();
    const checker = createUpdateChecker({
      storage,
      fetchImpl: okFetch(latest()),
      now: () => 10,
      platform: "android",
      onUpdate,
    });
    const update = await checker.check();
    checker.snooze(update);
    onUpdate.mockClear();
    await checker.check();
    expect(onUpdate).not.toHaveBeenCalled();
    expect((await checker.check({ manual: true }))?.version).toBe("99.0.0");
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe("installUpdate", () => {
  const update = { version: "99.0.0", page: `${RELEASES_URL}/tag/${newer}`, asset: apk };

  it("hands the APK to the Android app and marks the version being installed", async () => {
    const installUpdateNative = vi.fn(async () => ({ started: true }));
    const g = {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: { IrisLink: { installUpdate: installUpdateNative } },
      },
    };
    const storage = memoryStorage();
    expect(await installUpdate(update, { platform: "android", storage, g })).toBe("started");
    expect(installUpdateNative).toHaveBeenCalledWith({ url: apk.url, name: apk.name });
    expect(storage.getItem(KEYS.installing)).toBe("99.0.0");
  });

  it("reports the Android install permission", async () => {
    const g = {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: { IrisLink: { installUpdate: async () => ({ needsPermission: true }) } },
      },
    };
    expect(await installUpdate(update, { platform: "android", storage: memoryStorage(), g })).toBe(
      "permission",
    );
  });

  it("runs the Windows installer through the desktop app", async () => {
    const exe = {
      name: "Iris_99.0.0_x64-setup.exe",
      url: `${DOWNLOAD_PREFIX}${newer}/Iris_99.0.0_x64-setup.exe`,
      size: 1,
    };
    const invoke = vi.fn(async () => undefined);
    const g = { __TAURI_INTERNALS__: { invoke } };
    expect(
      await installUpdate(
        { ...update, asset: exe },
        { platform: "windows", storage: memoryStorage(), g },
      ),
    ).toBe("started");
    expect(invoke).toHaveBeenCalledWith("install_update", { url: exe.url, name: exe.name });
  });

  it("clears the marker and reports a failed download", async () => {
    const g = {
      __TAURI_INTERNALS__: { invoke: async () => Promise.reject(new Error("download failed")) },
    };
    const storage = memoryStorage();
    const exe = {
      name: "Iris_99.0.0_x64-setup.exe",
      url: `${DOWNLOAD_PREFIX}${newer}/Iris_99.0.0_x64-setup.exe`,
      size: 1,
    };
    expect(
      await installUpdate({ ...update, asset: exe }, { platform: "windows", storage, g }),
    ).toBe("failed");
    expect(storage.getItem(KEYS.installing)).toBeNull();
  });

  it("opens the release page in a browser, or when there is no installer", async () => {
    const open = vi.fn();
    expect(
      await installUpdate(
        { ...update, asset: null },
        { platform: "android", storage: memoryStorage(), g: { open } },
      ),
    ).toBe("opened");
    expect(open).toHaveBeenCalledWith(update.page, "_blank", "noopener");
    open.mockClear();
    expect(
      await installUpdate(update, { platform: "web", storage: memoryStorage(), g: { open } }),
    ).toBe("opened");
    expect(open).toHaveBeenCalledWith(apk.url, "_blank", "noopener");
  });
});

describe("openExternal", () => {
  it("uses the desktop app, then the Android app, then a new tab", async () => {
    const invoke = vi.fn(async () => undefined);
    await openExternal(VENMO_URL, { __TAURI_INTERNALS__: { invoke } });
    expect(invoke).toHaveBeenCalledWith("open_external", { url: VENMO_URL });
    const openUrl = vi.fn(async () => undefined);
    await openExternal(VENMO_URL, {
      Capacitor: { isNativePlatform: () => true, Plugins: { IrisLink: { openUrl } } },
    });
    expect(openUrl).toHaveBeenCalledWith({ url: VENMO_URL });
    const open = vi.fn();
    await openExternal(VENMO_URL, { open });
    expect(open).toHaveBeenCalledWith(VENMO_URL, "_blank", "noopener");
  });
});

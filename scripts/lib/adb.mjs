/**
 * Shared adb helpers for the device scripts (decision PK-5). A device is chosen by model or by Android API level, never
 * typed into a command. Serials stay in memory: nothing here returns one to a caller that prints it. emulator-5560 is
 * a running emulator that no script may touch.
 */
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

export const NEVER_TOUCH = ["emulator-5560"];

const DEVICE_STATES = new Set(["device", "offline", "unauthorized", "recovery", "sideload", "bootloader", "rescue"]);

export function adbBinary(env = process.env) {
  const local = env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  const sdk = env.ANDROID_HOME || join(local, "Android", "Sdk");
  return join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb");
}

/** Parses `adb devices` output into { serial, state } rows. The header line and daemon notices are skipped. */
export function parseAdbDevices(text) {
  const rows = [];
  for (const line of String(text).split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2 && DEVICE_STATES.has(parts[1])) rows.push({ serial: parts[0], state: parts[1] });
  }
  return rows;
}

/** Runs adb. Throws when adb fails. With a serial, the command goes to that one device. */
export function runAdb(args, { serial, timeout = 60_000, maxBuffer = 64 * 1024 * 1024 } = {}) {
  const full = serial ? ["-s", serial, ...args] : args;
  return execFileSync(adbBinary(), full, {
    encoding: "utf8",
    timeout,
    maxBuffer,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** The fields a report may print about a device. The serial is left out on purpose. */
export function publicDevice(device) {
  return { model: device.model, sdk: device.sdk, release: device.release };
}

/** Keeps the devices that match the filter. An empty filter matches every ready device. */
export function matchDevices(devices, { model, api } = {}) {
  return devices.filter(
    (d) => (model === undefined || d.model === model) && (api === undefined || d.sdk === Number(api)),
  );
}

/** Attached devices in the `device` state, with their model, SDK and release. Skips NEVER_TOUCH. */
export function listReadyDevices() {
  let text = "";
  try {
    text = runAdb(["devices"], { timeout: 30_000 });
  } catch {
    return [];
  }
  const out = [];
  for (const { serial, state } of parseAdbDevices(text)) {
    if (state !== "device" || NEVER_TOUCH.includes(serial)) continue;
    try {
      const prop = (name) => runAdb(["shell", "getprop", name], { serial, timeout: 20_000 }).trim();
      out.push({
        serial,
        model: prop("ro.product.model"),
        sdk: Number(prop("ro.build.version.sdk")),
        release: prop("ro.build.version.release"),
      });
    } catch {
      // A device that cannot answer is left out of the list.
    }
  }
  return out;
}

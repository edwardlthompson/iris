import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hapticKindFor, playHaptic } from "../www/haptics.js";

const boot = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "www", "boot.js"),
  "utf8",
);
const host = globalThis as unknown as { Capacitor?: unknown };

/** Installs a fake IrisLink plugin with a haptic method, as the Android app's Capacitor bridge would. */
function setHaptic(haptic = vi.fn(async () => undefined)) {
  host.Capacitor = { isNativePlatform: () => true, Plugins: { IrisLink: { haptic } } };
  return haptic;
}

afterEach(() => {
  delete host.Capacitor;
});

describe("hapticKindFor", () => {
  it("maps each app event to one kind", () => {
    expect(hapticKindFor("send")).toBe("send");
    expect(hapticKindFor("turn_complete")).toBe("done");
    expect(hapticKindFor("tool_approval")).toBe("attention");
    expect(hapticKindFor("approval")).toBe("attention");
    expect(hapticKindFor("needs_you")).toBe("attention");
    expect(hapticKindFor("error")).toBe("error");
    expect(hapticKindFor("stop")).toBe("stop");
    expect(hapticKindFor("select")).toBe("select");
  });

  it("plays nothing for other events, including names that only look like keys", () => {
    for (const event of ["chat", "status", "paired", "", undefined, "constructor", "__proto__"] as (
      string | undefined
    )[]) {
      expect(hapticKindFor(event as string)).toBeNull();
    }
  });
});

describe("playHaptic", () => {
  it("does nothing outside the Android app", async () => {
    await expect(playHaptic("done")).resolves.toBe(false);
  });

  it("sends the kind to the native plugin inside the app", async () => {
    const haptic = setHaptic();
    await expect(playHaptic("done")).resolves.toBe(true);
    expect(haptic).toHaveBeenCalledWith({ kind: "done" });
  });

  it("sends nothing for a kind it does not know", async () => {
    const haptic = setHaptic();
    await expect(playHaptic("buzz")).resolves.toBe(false);
    expect(haptic).not.toHaveBeenCalled();
  });

  it("reports a plugin failure as not played, without throwing", async () => {
    setHaptic(
      vi.fn(async () => {
        throw new Error("no window");
      }),
    );
    await expect(playHaptic("error")).resolves.toBe(false);
  });
});

describe("boot.js plays the haptic for each event it handles", () => {
  it("imports the haptic map and the player from their module", () => {
    expect(boot).toMatch(/import \{[^}]*\bplayHaptic\b[^}]*\} from "\.\/haptics\.js"/);
    expect(boot).toMatch(/import \{[^}]*\bhapticKindFor\b[^}]*\} from "\.\/haptics\.js"/);
  });

  it("plays the haptic for every host message, from one place", () => {
    expect(boot).toMatch(/void playHaptic\(hapticKindFor\(msg\.type\)\);/);
  });

  it("plays the send haptic when a prompt goes out", () => {
    expect(boot).toMatch(/ws\.send\(JSON\.stringify\(payload\)\);\s*void playHaptic\("send"\);/);
  });

  it("plays the stop haptic from both stop controls", () => {
    expect(boot.match(/void playHaptic\("stop"\);/g) ?? []).toHaveLength(2);
  });
});

describe("select haptic on settings picks", () => {
  const settings = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "..", "www", "settings-sheet.js"),
    "utf8",
  );

  it("imports the select mapping and the player", () => {
    expect(settings).toMatch(/import \{[^}]*\bplayHaptic\b[^}]*\} from "\.\/haptics\.js"/);
    expect(settings).toMatch(/import \{[^}]*\bhapticKindFor\b[^}]*\} from "\.\/haptics\.js"/);
  });

  it("plays select in each pick handler, and not in the close path", () => {
    for (const pick of ["data-mode", "data-level", "data-theme-pick"]) {
      const start = settings.indexOf(`closest("[${pick}],[data-close]")`);
      expect(start, pick).toBeGreaterThan(-1);
      const handler = settings.slice(start, settings.indexOf("};", start));
      expect(handler, pick).toContain('playHaptic(hapticKindFor("select"))');
      expect(handler.indexOf("closeSheet()"), pick).toBeGreaterThan(
        handler.indexOf("return closeSheet()"),
      );
    }
  });
});

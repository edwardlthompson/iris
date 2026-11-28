import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { formatElapsed, normalizeRunners, runCountLabel } from "../www/run-card-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("run card model", () => {
  it("formats elapsed seconds as m:ss", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(9.9)).toBe("0:09");
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(-3)).toBe("0:00");
  });

  it("pluralises the terminal count", () => {
    expect(runCountLabel(1)).toBe("1 terminal running");
    expect(runCountLabel(3)).toBe("3 terminals running");
  });

  it("uses host runners when provided and trims unsafe-length text", () => {
    const out = normalizeRunners(
      [{ label: "Cursor · Iris", activity: "x".repeat(300), since: null }],
      null,
    );
    expect(out).toHaveLength(1);
    expect(out[0].label).toBe("Cursor · Iris");
    expect(out[0].activity).toHaveLength(140);
    expect(out[0].since).toBeNull();
  });

  it("falls back to one runner from the single-turn fields when host sends none", () => {
    const out = normalizeRunners(undefined, {
      busy: true,
      label: "Claude",
      activity: "Read a.ts",
      since: 42,
    });
    expect(out).toEqual([{ label: "Claude", activity: "Read a.ts", since: 42 }]);
  });

  it("returns no runners when idle and no host list", () => {
    expect(normalizeRunners([], { busy: false, label: "x", activity: null, since: null })).toEqual(
      [],
    );
  });

  it("chat renders one run card with timer, Stop, and a collapsible tally", () => {
    const chat = readFileSync(join(www, "chat-ui.js"), "utf8");
    expect(chat).toMatch(/runCard/);
    expect(chat).toMatch(/data-stop/);
    expect(chat).toMatch(/data-run-toggle/);
    expect(chat).toMatch(/data-live-elapsed/);
    expect(chat).toMatch(/Agent is running/);
  });

  it("queue bar no longer renders its own running row", () => {
    const bars = readFileSync(join(www, "bars-ui.js"), "utf8");
    expect(bars).not.toMatch(/Agent is running/);
  });
});

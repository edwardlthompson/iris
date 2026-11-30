import { describe, expect, it } from "vitest";
import { buildRunnerTally, cleanWindowTitle } from "./run-tally.js";

const idle = { busy: false, activity: null, since: null };

describe("buildRunnerTally", () => {
  it("lists only busy Cursor windows, labelled by cleaned title", () => {
    const out = buildRunnerTally({
      windows: [
        { title: "Iris — Cursor", busy: true, activity: "Edit control.ts" },
        { title: "Other — Cursor", busy: false, activity: null },
      ],
      antigravity: idle,
      fallback: { busy: false, label: "Agent", activity: null, since: null },
      cursorFallback: null,
    });
    expect(out).toEqual([{ label: "Cursor · Iris", activity: "Edit control.ts", since: null }]);
  });

  it("adds Antigravity with its start time when its brain is busy", () => {
    const out = buildRunnerTally({
      windows: [],
      antigravity: { busy: true, activity: "Running tests", since: 1000 },
      fallback: { busy: true, label: "Gemini", activity: null, since: null },
      cursorFallback: null,
    });
    expect(out).toEqual([{ label: "Antigravity", activity: "Running tests", since: 1000 }]);
  });

  it("uses the single-turn fallback only when no terminal is detected", () => {
    const out = buildRunnerTally({
      windows: [],
      antigravity: idle,
      fallback: { busy: true, label: "Claude", activity: "Read x.ts", since: 5 },
      cursorFallback: null,
    });
    expect(out).toEqual([{ label: "Claude", activity: "Read x.ts", since: 5 }]);
  });

  it("returns empty when nothing is busy", () => {
    expect(
      buildRunnerTally({
        windows: [{ title: "A — Cursor", busy: false, activity: null }],
        antigravity: idle,
        fallback: { busy: false, label: "Agent", activity: null, since: null },
        cursorFallback: null,
      }),
    ).toEqual([]);
  });

  it("applies the Iris cursor activity only when exactly one Cursor window is busy", () => {
    const one = buildRunnerTally({
      windows: [{ title: "Iris — Cursor", busy: true, activity: null }],
      antigravity: idle,
      fallback: { busy: true, label: "Cursor Agent", activity: null, since: null },
      cursorFallback: "$ pnpm test",
    });
    expect(one[0]?.activity).toBe("$ pnpm test");

    const two = buildRunnerTally({
      windows: [
        { title: "A — Cursor", busy: true, activity: null },
        { title: "B — Cursor", busy: true, activity: null },
      ],
      antigravity: idle,
      fallback: { busy: true, label: "Cursor Agent", activity: null, since: null },
      cursorFallback: "$ pnpm test",
    });
    expect(two.map((r) => r.activity)).toEqual([null, null]);
  });

  it("adds Claude Code sessions run outside Iris after the other runners", () => {
    const out = buildRunnerTally({
      windows: [{ title: "Iris — Cursor", busy: true, activity: null }],
      antigravity: idle,
      fallback: { busy: false, label: "Agent", activity: null, since: null },
      cursorFallback: null,
      claude: [{ label: "Claude Code · Iris", activity: null, since: 7 }],
    });
    expect(out.map((r) => r.label)).toEqual(["Cursor · Iris", "Claude Code · Iris"]);
  });
});

describe("cleanWindowTitle", () => {
  it("strips the IDE suffix and caps length", () => {
    expect(cleanWindowTitle("Iris — Cursor")).toBe("Iris");
    expect(cleanWindowTitle("repo - Cursor")).toBe("repo");
    expect(cleanWindowTitle("")).toBe("");
    expect(cleanWindowTitle("x".repeat(200))).toHaveLength(60);
  });
});

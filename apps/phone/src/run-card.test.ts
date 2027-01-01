import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runningLabel } from "../www/bars-ui.js";
import {
  formatElapsed,
  normalizeRunners,
  runCardBusy,
  runCountLabel,
  runTitle,
  stopStatusText,
} from "../www/run-card-model.js";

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
    expect(chat).toMatch(/runTitle\(runStageText\)/);
  });

  it("titles the card with the stage the turn is in, so it never looks idle", () => {
    expect(runTitle("")).toBe("Agent is running");
    expect(runTitle("Sending your prompt…")).toBe("Sending your prompt…");
    expect(runTitle("  Routing to   Claude Opus 5.5…\n")).toBe("Routing to Claude Opus 5.5…");
    expect(runTitle("x".repeat(200))).toHaveLength(80);
  });

  it("keeps the card up from the send: the page sets a stage and clears it only when the turn ends", () => {
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(boot).toMatch(/setRunStage\("Sending your prompt…"\)/);
    expect(boot).toMatch(/if \(!holdRun\) setRunStage\(""\)/);
    expect(boot).toMatch(/if \(msg\.runStage && !userStopped\) setRunStage\(msg\.runStage\)/);
  });

  it("Stop / cancel keeps the queue: prompt_result cancelled and the 25s watchdog never flush after Stop", () => {
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(boot).toMatch(/msg\.stopReason === "cancelled"/);
    expect(boot).toMatch(/msg\.stopReason === "interrupted"/);
    expect(boot).toMatch(/userStopped = true/);
    expect(boot).toMatch(/Never flush the kept queue on the 25s watchdog after Stop/);
    expect(boot).toMatch(/holdRun && !userStopped && holdSince/);
    expect(boot).toMatch(/if \(!userStopped\) flushQueue\(\)/);
  });

  it("the host pushes every stage change live, and the phone keeps the card up on each one", () => {
    const host = readFileSync(
      join(www, "..", "..", "..", "packages", "host", "src", "control.ts"),
      "utf8",
    );
    expect(host).toMatch(/stageSink = \(stage\) => broadcast\(\{ type: "run_stage", stage/);
    expect(host).toMatch(/setPromptStage\(text: string \| null\)|const setPromptStage = \(text/);
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(boot).toMatch(/msg\.type === "run_stage"/);
    expect(boot).toMatch(/setRunStage\(msg\.stage\)/);
  });

  it("queue bar shows the running bubble above the composer, with a pulse and Stop", () => {
    const bars = readFileSync(join(www, "bars-ui.js"), "utf8");
    expect(bars).toMatch(/<i><\/i>/);
    expect(bars).toMatch(/data-stop class="stop-gen"/);
  });

  it("the card follows the host's busy state too, so a repaint or a reload does not hide a live run", () => {
    expect(runCardBusy({ userStopped: false, holdRun: false, hostBusy: true })).toBe(true);
    expect(runCardBusy({ userStopped: false, holdRun: true, hostBusy: false })).toBe(true);
    expect(runCardBusy({ userStopped: true, holdRun: true, hostBusy: true })).toBe(false);
    expect(runCardBusy({})).toBe(false);
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(boot).toMatch(/setRunBusy\(runCardBusy\(/);
  });

  it("after Stop, the status names any agent still running in its own app", () => {
    expect(stopStatusText([])).toBe("Stopped");
    expect(stopStatusText(undefined)).toBe("Stopped");
    expect(stopStatusText(["Antigravity", "Cursor Agent"])).toBe(
      "Stopped Iris's turn. Still running in another app: Antigravity, Cursor Agent. Stop that agent in its own app.",
    );
  });

  it("the bubble names the agent that is working", () => {
    expect(runningLabel([])).toBe("Agent is running");
    expect(runningLabel([{ label: "Claude Code", activity: "Read a.ts" }])).toBe(
      "Claude Code is working: Read a.ts",
    );
    expect(runningLabel([{ label: "Claude" }, { label: "Cursor" }])).toBe("2 agents running");
  });
});

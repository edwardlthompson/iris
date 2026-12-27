import { describe, expect, it } from "vitest";
import { normalizePmModeChoice, shouldAutoEnablePm } from "./pm-auto.js";

describe("Stage 1 automatic Project Manager classifier", () => {
  it("normalizes legacy booleans and string choices with auto as default", () => {
    expect(normalizePmModeChoice(undefined)).toBe("auto");
    expect(normalizePmModeChoice("auto")).toBe("auto");
    expect(normalizePmModeChoice(true)).toBe("on");
    expect(normalizePmModeChoice("on")).toBe("on");
    expect(normalizePmModeChoice(false)).toBe("off");
    expect(normalizePmModeChoice("off")).toBe("off");
  });

  it("keeps small focused prompts in direct coding chat", () => {
    expect(shouldAutoEnablePm({ text: "Fix the typo in README.md" }).enabled).toBe(false);
    expect(shouldAutoEnablePm({ text: "Rebuild and install the APK" }).enabled).toBe(false);
    expect(shouldAutoEnablePm({ text: "Why does the feed tab show empty?" }).enabled).toBe(false);
    expect(
      shouldAutoEnablePm({ text: "Make the star icon brighter yellow on hover" }).enabled,
    ).toBe(false);
  });

  it("auto-enables PM on multi-module, cross-app, recurring, explicit, or high-complexity prompts", () => {
    expect(
      shouldAutoEnablePm({
        text: "Overhaul AetherFeed sync and podcast controls across desktop and Android",
      }).enabled,
    ).toBe(true);
    expect(
      shouldAutoEnablePm({ text: "Audit Iris, Continuum Calendar, and Argus for broken CI tests" })
        .enabled,
    ).toBe(true);
    expect(
      shouldAutoEnablePm({ text: "Every morning patrol Argus PRs and notify me of failures" })
        .enabled,
    ).toBe(true);
    expect(
      shouldAutoEnablePm({ text: "Use the project manager to coordinate this refactor" }).enabled,
    ).toBe(true);
    expect(
      shouldAutoEnablePm({
        text: "Design and implement a full end-to-end migration pipeline that coordinates schema updates, tests, verification gates, rollback hooks, and documentation updates across every package",
        stage1: { kind: "preset", preset: "expensive", score: 6, signals: ["refactor"] },
      }).enabled,
    ).toBe(true);
  });
});

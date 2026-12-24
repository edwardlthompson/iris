import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { describeNoLeg } from "./no-leg-detail.js";

// Rule R-07 (docs/IRIS_RULES.md): every reason the leg checks can return has its own sentence. A missing sentence
// shows the bare "not ready." that told the owner nothing about Venice or OpenCode.

const LEG_STATE_SOURCE = readFileSync(
  fileURLToPath(new URL("./leg-auth-state.ts", import.meta.url)),
  "utf8",
);

/** The reason names, read from the LegAuthReason union itself, so a new reason cannot skip this test. */
function legAuthReasons(): string[] {
  const start = LEG_STATE_SOURCE.indexOf("export type LegAuthReason");
  const end = LEG_STATE_SOURCE.indexOf(";", start);
  return [...LEG_STATE_SOURCE.slice(start, end).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
}

describe("every leg reason has its own text", () => {
  const reasons = legAuthReasons();

  it("reads the reason list from leg-auth-state.ts", () => {
    expect(reasons).toEqual(
      expect.arrayContaining([
        "not_configured",
        "auth_lost",
        "proxy_down",
        "proxy_timeout",
        "proxy_rejected",
        "proxy_error",
        "no_credits",
        "not_installed",
      ]),
    );
  });

  for (const reason of reasons) {
    it(`"${reason}" says more than "not ready."`, () => {
      const text = describeNoLeg({
        legs: [{ id: "probe", label: "Probe", enabled: false, disabledReason: reason }],
        pinned: null,
        holdNotes: [],
      });
      expect(text).not.toBe("Probe: not ready.");
      expect(text).toMatch(/^Probe: \S/);
    });
  }
});

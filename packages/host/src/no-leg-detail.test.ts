import { describe, expect, it } from "vitest";
import { describeNoLeg, type LegFact } from "./no-leg-detail.js";

const LEGS: LegFact[] = [
  { id: "cursor", label: "Cursor", enabled: false, disabledReason: "cli_not_ready" },
  { id: "claude", label: "Claude Code", enabled: true, disabledReason: null },
  { id: "antigravity", label: "Antigravity", enabled: false, disabledReason: "cli_not_ready" },
  { id: "grok", label: "Grok Build", enabled: false, disabledReason: "login_required" },
];

describe("describeNoLeg", () => {
  it("says which leg the prompt is pinned to, what that leg is missing, and when it returns", () => {
    const text = describeNoLeg({
      legs: LEGS,
      pinned: "antigravity",
      holdNotes: ["Antigravity · Claude/GPT is out of quota until Dec 5, 10:16 AM."],
    });
    expect(text).toContain("pinned to Antigravity");
    expect(text).toContain("Antigravity: not ready");
    expect(text).toContain("out of quota until Dec 5, 10:16 AM");
    expect(text).toContain("Choose Auto");
  });

  it("lists each leg's reason when nothing is pinned", () => {
    const text = describeNoLeg({ legs: LEGS, pinned: null, holdNotes: [] });
    expect(text).not.toContain("pinned");
    expect(text).toContain("Cursor: not ready");
    expect(text).toContain("Grok Build: not signed in");
  });

  it("says a ready leg has no model left to run", () => {
    expect(describeNoLeg({ legs: LEGS, pinned: null, holdNotes: [] })).toContain(
      "Claude Code: ready, but none of its models has quota left",
    );
  });

  it("lists each held family's note once", () => {
    const note = "Antigravity · Claude/GPT is out of quota until Dec 5, 10:16 AM.";
    const text = describeNoLeg({ legs: LEGS, pinned: null, holdNotes: [note, note] });
    expect(text.split(note).length - 1).toBe(1);
  });
});

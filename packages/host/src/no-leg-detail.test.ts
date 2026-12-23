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

  it("says a ready leg could not take the prompt, without claiming its quota is gone", () => {
    const text = describeNoLeg({ legs: LEGS, pinned: null, holdNotes: [] });
    expect(text).toContain("Claude Code: ready, but none of its models could take this prompt");
    expect(text).not.toContain("has quota left");
  });

  it("names the tiers you have switched off, so a skipped leg is not blamed on quota", () => {
    const text = describeNoLeg({
      legs: LEGS,
      pinned: null,
      holdNotes: [],
      tiersOff: ["free", "balanced", "expensive"],
    });
    expect(text).toContain("Tiers you have switched off: Free, Balanced, Expensive.");
    expect(text).toContain("Their models are skipped until you turn one back on.");
  });

  it("leaves out the tier line when no tier is switched off", () => {
    const text = describeNoLeg({ legs: LEGS, pinned: null, holdNotes: [], tiersOff: [] });
    expect(text).not.toContain("switched off");
  });

  it("lists each held family's note once", () => {
    const note = "Antigravity · Claude/GPT is out of quota until Dec 5, 10:16 AM.";
    const text = describeNoLeg({ legs: LEGS, pinned: null, holdNotes: [note, note] });
    expect(text.split(note).length - 1).toBe(1);
  });

  it.each([
    ["proxy_down", "the LiteLLM proxy on port 4000 is not answering"],
    ["proxy_rejected", "the LiteLLM proxy refused the saved master key"],
    ["proxy_error", "the LiteLLM proxy answered with a server error"],
    ["proxy_timeout", "the LiteLLM proxy did not answer in time"],
    ["no_credits", "the Venice balance is empty"],
    ["auth_lost", "Venice rejected the API key"],
  ])("names the Venice reason %s in the leg's line", (reason, phrase) => {
    const text = describeNoLeg({
      legs: [
        {
          id: "venice",
          label: "Venice (LiteLLM + OpenCode)",
          enabled: false,
          disabledReason: reason,
        },
      ],
      pinned: null,
      holdNotes: [],
    });
    expect(text).toContain(`Venice (LiteLLM + OpenCode): ${phrase}`);
    expect(text).not.toContain("not ready.");
  });
});

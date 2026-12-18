import { describe, expect, it } from "vitest";
import { countOpenRows, sprintNamed } from "./pool-build-plan.js";

// The legend and the rules of a real board print the open glyph inside a sentence. None of them is a row.
const LEGEND = [
  "**Legend:** owner `AGENT`/`HUMAN`/`ADB`/`AUTO` · venue `[LOCAL]`/`[CLOUD]` · state 🔲 open · ✅ done · ❌ blocked",
  "**Row form:** `N. 🔲 [AGENT][LOCAL] Task — scope: path` · after AGENT rows run the gates",
  "",
  "> **Auto-checkoff rule:** when an item's work is implemented AND verified (compile/test/smoke green),",
  "> flip its 🔲 → ✅ (and the matching Parallel-table row) in the same session — never leave a",
  "> verified item open.",
  ">",
  "> missing ⇒ the row stays 🔲.",
].join("\n");

const SPRINT_84 = [
  "### Sprint 84 — Hands-on run enablement",
  "",
  "1. ✅ [AGENT][LOCAL] Ship fixtures — scope: `scripts/fixtures/`",
  "2. ✅ [AGENT][LOCAL] Desktop seed — scope: `examples/desktop/`",
  "",
  "#### Sprint 84 Parallel",
  "",
  "| Task | Owner | Scope |",
  "|------|-------|-------|",
  "| Sample fixtures | AGENT[LOCAL] | `scripts/fixtures/` |",
].join("\n");

describe("countOpenRows", () => {
  it("does not count the legend and the rules as open rows", () => {
    expect(countOpenRows(`${LEGEND}\n\n${SPRINT_84}\n`)).toBe(0);
  });

  it("counts numbered rows, bullet rows and table rows that start with the open glyph", () => {
    const plan = [
      "5. 🔲 [AGENT][LOCAL] LAN hub — scope: `sync/`",
      "6. ✅ [AGENT][LOCAL] Docs — scope: `docs/`",
      "- 🔲 [HUMAN] Review PR #58 — scope: release",
      "| 🔲 | Smoke the desktop | AGENT |",
      "  - 🔲 [ADB] Pair the phone",
    ].join("\n");
    expect(countOpenRows(plan)).toBe(4);
  });

  it("counts only the sprint the request names, parallel table included", () => {
    const plan = [
      LEGEND,
      "",
      "### Sprint 83 — Earlier work",
      "1. 🔲 [AGENT][LOCAL] Left over from before — scope: `a/`",
      "",
      SPRINT_84.replace("2. ✅", "2. 🔲"),
      "",
      "### Sprint 85 — Later work",
      "1. 🔲 [AGENT][LOCAL] Not started — scope: `b/`",
      "",
      "## Release review",
      "- 🔲 [HUMAN] Review PR #58 — scope: release",
    ].join("\n");
    expect(countOpenRows(plan, "Finish the remaining open items under Sprint 84.")).toBe(1);
    expect(countOpenRows(plan, "Finish the remaining open items under Sprint 85.")).toBe(1);
    expect(countOpenRows(plan)).toBe(4);
  });

  it("falls back to the whole plan when the named sprint is not in it", () => {
    const plan = `${SPRINT_84}\n\n- 🔲 [HUMAN] Review PR #58 — scope: release\n`;
    expect(countOpenRows(plan, "Finish Sprint 12.")).toBe(1);
  });

  it("does not match Sprint 8 to the Sprint 84 heading", () => {
    const plan = `${SPRINT_84.replace("2. ✅", "2. 🔲")}\n\n- 🔲 [HUMAN] Review PR #58 — scope: release\n`;
    // No "Sprint 8" section exists, so the whole plan is counted.
    expect(countOpenRows(plan, "Finish Sprint 8.")).toBe(2);
  });

  it("ignores rows and headings inside code fences", () => {
    const plan = [
      "### Sprint 84 — Real",
      "1. ✅ [AGENT][LOCAL] Done — scope: `a/`",
      "",
      "```md",
      "### Sprint 85 — Example",
      "1. 🔲 [AGENT][LOCAL] Example row — scope: `b/`",
      "```",
    ].join("\n");
    expect(countOpenRows(plan)).toBe(0);
    expect(countOpenRows(plan, "Sprint 84")).toBe(0);
  });

  it("reads Windows line endings", () => {
    expect(countOpenRows("1. 🔲 [AGENT][LOCAL] a\r\n2. 🔲 [AGENT][LOCAL] b\r\n")).toBe(2);
  });
});

describe("sprintNamed", () => {
  it("takes the last sprint named, because the request follows any earlier chat quoted above it", () => {
    const wrapped =
      "Earlier Iris chat: Assistant: Sprint 83 is archived.\n\nUser: Finish the remaining 4 open items under Sprint 84.";
    expect(sprintNamed(wrapped)).toBe("84");
  });

  it("returns null when no sprint is named", () => {
    expect(sprintNamed("Fix the login bug")).toBeNull();
    expect(sprintNamed("")).toBeNull();
  });
});

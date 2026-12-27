import { describe, expect, it } from "vitest";
import { hiddenLegIdsFromStorage, legRowHtml, legsListHtml } from "../www/legs-list-model.js";

const cursor = {
  id: "cursor",
  label: "Cursor",
  disconnectable: true,
  connected: false,
  enabled: false,
  disconnected: false,
};
const claude = {
  id: "claude",
  label: "Claude Code",
  disconnectable: true,
  connected: true,
  enabled: true,
  disconnected: false,
};
const grok = {
  id: "grok",
  label: "Grok Build",
  disconnectable: true,
  connected: false,
  enabled: false,
  disconnected: true,
};

describe("the saved list of hidden legs", () => {
  it("reads the saved ids", () => {
    expect(hiddenLegIdsFromStorage('["cursor","grok"]')).toEqual(["cursor", "grok"]);
  });

  it("treats missing or broken storage as no hidden legs", () => {
    expect(hiddenLegIdsFromStorage(null)).toEqual([]);
    expect(hiddenLegIdsFromStorage("{oops")).toEqual([]);
    expect(hiddenLegIdsFromStorage('{"a":1}')).toEqual([]);
  });

  it("drops any entry that is not text", () => {
    expect(hiddenLegIdsFromStorage('["cursor", 3, null]')).toEqual(["cursor"]);
  });
});

describe("Hide takes a command-line leg off the list and out of routing; Restore brings it back", () => {
  it("offers Hide on a command-line leg already disconnected in Iris", () => {
    expect(legRowHtml({ ...cursor, disconnected: true }, { hideable: true })).toContain(
      'data-leg-hide="cursor"',
    );
  });

  it("offers no Hide while the leg still offers Disconnect, even when it is not ready", () => {
    const html = legRowHtml(cursor, { hideable: true });
    expect(html).not.toContain("data-leg-hide");
    expect(html).toContain("data-leg-disconnect");
  });

  it("offers no Hide on a leg that is not ready, as the Antigravity row showed on the OnePlus", () => {
    const antigravity = {
      id: "antigravity",
      label: "Antigravity",
      disconnectable: true,
      connected: false,
      enabled: false,
      disconnected: false,
    };
    const html = legsListHtml({ legs: [antigravity] });
    expect(html).not.toContain("data-leg-hide");
    expect(html).toContain("data-leg-disconnect");
  });

  it("offers Hide on a leg that is already disconnected", () => {
    expect(legRowHtml(grok, { hideable: true })).toContain('data-leg-hide="grok"');
  });

  it("never offers Hide on a connected leg, which must be disconnected first", () => {
    expect(legRowHtml(claude, { hideable: true })).not.toContain("data-leg-hide");
  });

  it("leaves a hidden leg off the list and counts it on the Show hidden chip", () => {
    const html = legsListHtml({ legs: [cursor, claude], hiddenLegIds: ["cursor"] });
    expect(html).not.toContain('data-leg="cursor"');
    expect(html).toContain('data-leg="claude"');
    expect(html).toMatch(/data-show-hidden[^>]*aria-pressed="false"/);
    expect(html).toContain("Show 1 hidden");
  });

  it("lists a hidden leg with Restore when Show hidden is on, and no Hide", () => {
    const html = legsListHtml({
      legs: [cursor, claude],
      hiddenLegIds: ["cursor"],
      showHidden: true,
    });
    expect(html).toContain('data-leg-restore="cursor"');
    expect(html).not.toContain('data-leg-hide="cursor"');
  });

  it("shows no Show hidden chip when nothing is hidden", () => {
    expect(legsListHtml({ legs: [cursor] })).not.toContain("data-show-hidden");
  });
});

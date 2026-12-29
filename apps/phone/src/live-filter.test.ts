import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  categoryOf,
  filterActive,
  filterPanelHtml,
  readFilter,
} from "../www/live-filter.js";

const ALL = [
  "lifecycle",
  "routing",
  "thinking",
  "prompts",
  "actions",
  "changes",
  "errors",
  "receipts",
  "others",
];

describe("live filter categories", () => {
  it("names the nine categories, in the order the panel shows them", () => {
    expect(CATEGORIES.map((c) => c.key)).toEqual(ALL);
  });

  it("puts every kind of item in exactly one category", () => {
    const cases: [object, string][] = [
      [{ kind: "thought", part: "thinking" }, "thinking"],
      [{ kind: "thought", part: "text" }, "prompts"],
      [{ kind: "tool" }, "actions"],
      [{ kind: "result" }, "actions"],
      [{ kind: "result", ok: false }, "errors"],
      [{ kind: "edit" }, "changes"],
      [{ kind: "prompt" }, "prompts"],
      [{ kind: "end" }, "lifecycle"],
      [{ kind: "sent" }, "prompts"],
      [{ kind: "start" }, "lifecycle"],
      [{ kind: "note" }, "others"],
      [{ kind: "note", tag: "stage1", text: "pick" }, "routing"],
      [{ kind: "proof_receipt", summary: "ok" }, "receipts"],
      [{ kind: "something-new" }, "others"],
    ];
    for (const [item, key] of cases) {
      expect(categoryOf(item)).toBe(key);
      expect(ALL).toContain(categoryOf(item));
    }
  });

  it("shows everything when nothing is saved, and keeps a choice of none", () => {
    expect(readFilter(null)).toEqual(ALL);
    expect(readFilter("[]")).toEqual([]);
  });

  it("migrates legacy v1 arrays keeping new v2 keys ON, drops bogus keys, and defaults unreadable JSON", () => {
    expect(readFilter('["actions","bogus"]')).toEqual([
      "actions",
      "lifecycle",
      "routing",
      "errors",
      "receipts",
    ]);
    expect(readFilter('{"v":2,"enabled":["actions","bogus"]}')).toEqual(["actions"]);
    expect(readFilter("{not json")).toEqual(ALL);
    expect(readFilter('"actions"')).toEqual(ALL);
  });

  it("reports whether any category is off", () => {
    expect(filterActive(readFilter(null))).toBe(false);
    expect(filterActive(["actions"])).toBe(true);
  });

  it("draws one switch per category, checked when it is on, with select all and none", () => {
    const html = filterPanelHtml(["actions", "others"]);
    for (const c of CATEGORIES) expect(html).toContain(`data-le-cat="${c.key}"`);
    expect(html.match(/role="switch"/g)).toHaveLength(9);
    expect(html).toContain('data-le-cat="actions" checked');
    expect(html).toContain('data-le-cat="others" checked');
    expect(html).not.toContain('data-le-cat="thinking" checked');
    expect(html).toContain("data-le-filter-all");
    expect(html).toContain("data-le-filter-none");
    expect(html).toContain("Code changes");
  });
});

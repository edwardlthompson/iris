import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  categoryOf,
  filterActive,
  filterPanelHtml,
  readFilter,
} from "../www/live-filter.js";

const ALL = ["thinking", "actions", "changes", "prompts", "others"];

describe("live filter categories", () => {
  it("names the five categories, in the order the panel shows them", () => {
    expect(CATEGORIES.map((c) => c.key)).toEqual(ALL);
  });

  it("puts every kind of item in exactly one category", () => {
    const cases: [object, string][] = [
      [{ kind: "thought", part: "thinking" }, "thinking"],
      [{ kind: "thought", part: "text" }, "prompts"],
      [{ kind: "tool" }, "actions"],
      [{ kind: "result" }, "actions"],
      [{ kind: "edit" }, "changes"],
      [{ kind: "prompt" }, "prompts"],
      [{ kind: "end" }, "prompts"],
      [{ kind: "sent" }, "prompts"],
      [{ kind: "start" }, "others"],
      [{ kind: "note" }, "others"],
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

  it("drops saved keys it does not know, and shows everything for a value it cannot read", () => {
    expect(readFilter('["actions","bogus"]')).toEqual(["actions"]);
    expect(readFilter("{not json")).toEqual(ALL);
    expect(readFilter('"actions"')).toEqual(ALL);
  });

  it("reports whether any category is off", () => {
    expect(filterActive(readFilter(null))).toBe(false);
    expect(filterActive(["actions"])).toBe(true);
  });

  it("draws one checkbox per category, checked when it is on, with select all and none", () => {
    const html = filterPanelHtml(["actions", "others"]);
    for (const c of CATEGORIES) expect(html).toContain(`data-le-cat="${c.key}"`);
    expect(html.match(/type="checkbox"/g)).toHaveLength(5);
    expect(html).toContain('data-le-cat="actions" checked');
    expect(html).toContain('data-le-cat="others" checked');
    expect(html).not.toContain('data-le-cat="thinking" checked');
    expect(html).toContain("data-le-filter-all");
    expect(html).toContain("data-le-filter-none");
    expect(html).toContain("Code changes");
  });
});

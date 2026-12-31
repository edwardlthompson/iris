import { describe, expect, it } from "vitest";
import { usageSortRowHtml } from "../www/usage-sort-row.js";

function buttons(html: string): string[] {
  return html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
}

describe("the usage sheet's sort row", () => {
  it("keeps A–Z and Leaderboard as words, and shows the remaining share as arrows and the ladder as an icon", () => {
    const html = usageSortRowHtml("name");
    expect(html).toMatch(/data-program-sort="name"[^>]*>A–Z<\/button>/);
    expect(html).toMatch(/data-program-sort="left-asc"[^>]*>↑<\/button>/);
    expect(html).toMatch(/data-program-sort="left-desc"[^>]*>↓<\/button>/);
    expect(html).toMatch(/data-program-sort="source-order"[^>]*aria-label="Ladder order"/);
    expect(html).toContain("<svg");
    expect(html).toMatch(/>Leaderboard<\/button>/);
    expect(html).not.toContain(">Remaining");
    expect(html).not.toContain(">Ladder<");
  });

  it("has one button for each order and one for the leaderboard", () => {
    expect(buttons(usageSortRowHtml("name"))).toHaveLength(5);
  });

  it("marks only the order in use as on and pressed", () => {
    const row = usageSortRowHtml("left-desc");
    const sorts = buttons(row).filter((b) => b.includes("data-program-sort="));
    const down = sorts.find((b) => b.includes('data-program-sort="left-desc"'));
    expect(down).toContain('class="sortBtn on sortIcon"');
    expect(down).toContain('aria-pressed="true"');
    const others = sorts.filter((b) => !b.includes('data-program-sort="left-desc"'));
    expect(others).toHaveLength(3);
    for (const b of others) expect(b).toContain('aria-pressed="false"');
  });

  it("keeps the leaderboard button wired to the leaderboard action", () => {
    expect(usageSortRowHtml("name")).toContain("data-usage-leaderboard");
  });
});

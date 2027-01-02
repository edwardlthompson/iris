import { describe, expect, it } from "vitest";
import { rankSkills, skillTerms } from "./skill-search.js";
import type { DiscoveredSkill } from "./skill-loader.js";

function skill(
  name: string,
  description: string,
  extra: Partial<DiscoveredSkill> = {},
): DiscoveredSkill {
  return { name, description, path: `/skills/${name}`, ...extra };
}

describe("skillTerms", () => {
  it("lowercases, splits on anything that is not a letter or digit, and drops stop words and single letters", () => {
    expect(skillTerms("Use the PDF-reader, for a-b files")).toEqual(["pdf", "reader", "files"]);
  });
});

describe("rankSkills", () => {
  it("ranks a name match above a description match", () => {
    const found = rankSkills(
      [skill("notes", "Write pdf summaries"), skill("pdf-export", "Turn documents into files")],
      "pdf",
    );
    expect(found.map((s) => s.name)).toEqual(["pdf-export", "notes"]);
  });

  it("returns nothing for a query made only of stop words", () => {
    expect(rankSkills([skill("pdf", "pdf")], "the and of")).toEqual([]);
  });

  it("never returns a disabled skill", () => {
    const found = rankSkills(
      [skill("pdf", "pdf tools", { disabled: true }), skill("pdf-2", "pdf")],
      "pdf",
    );
    expect(found.map((s) => s.name)).toEqual(["pdf-2"]);
  });

  it("keeps a large catalogue small, and breaks ties by name", () => {
    const many = Array.from({ length: 300 }, (_, i) =>
      skill(`report-${String(i).padStart(3, "0")}`, "report tool"),
    );
    const found = rankSkills(many, "report");
    expect(found).toHaveLength(8);
    expect(found[0]?.name).toBe("report-000");
  });

  it("honours a smaller limit and never returns zero items for a real match", () => {
    const list = [skill("alpha", "chart"), skill("beta", "chart")];
    expect(rankSkills(list, "chart", 1)).toHaveLength(1);
    expect(rankSkills(list, "chart", 0)).toHaveLength(1);
  });
});

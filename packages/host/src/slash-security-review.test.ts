import { describe, expect, it } from "vitest";
import { BUILTIN_SLASH_ALIASES, translateSlashHabit } from "./slash-translator.js";

describe("/security-review (A-034)", () => {
  it("opens read-only Review mode with a security-focused audit of the uncommitted diff", () => {
    const t = translateSlashHabit("/security-review");
    expect(t).toMatchObject({ kind: "mode", from: "security-review", mode: "review" });
    if (t?.kind !== "mode") throw new Error("expected a mode translation");
    expect(t.prompt).toContain("Security review");
    expect(t.prompt).toContain("injection");
    expect(t.prompt).toContain("file and line");
  });

  it("narrows the audit to the text after the command", () => {
    const t = translateSlashHabit("/security-review src/auth.ts");
    if (t?.kind !== "mode") throw new Error("expected a mode translation");
    expect(t.prompt).toContain("Focus on: src/auth.ts");
  });

  it("is listed with the other built-in aliases, so the phone can offer it", () => {
    expect(BUILTIN_SLASH_ALIASES.map((a) => a.name)).toContain("security-review");
  });

  it("leaves /review as it was", () => {
    const t = translateSlashHabit("/review");
    expect(t).toMatchObject({ kind: "mode", from: "review", mode: "review" });
    if (t?.kind !== "mode") throw new Error("expected a mode translation");
    expect(t.prompt).toBe(
      "Review the uncommitted git diff for bugs, security risks, and missing tests.",
    );
  });
});

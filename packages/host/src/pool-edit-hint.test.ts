import { describe, expect, it } from "vitest";
import { closestWindowHint } from "./pool-edit-hint.js";

const plan = ["# Plan", "", "## Do now", "1. alpha", "2. beta", "", "## Archive", "3. gamma"].join(
  "\n",
);

describe("closestWindowHint", () => {
  it("shows the region the target was meant for, numbered", () => {
    const hint = closestWindowHint(plan, "## Do now\n1. alpha\n2. beta");
    expect(hint).toContain("3|## Do now");
    expect(hint).toContain("5|2. beta");
  });

  it("marks the line where the target stops matching", () => {
    const hint = closestWindowHint(plan, "## Do now\n1. alpha\n2. BETA-typo");
    expect(hint).toContain(">5|2. beta");
    expect(hint).not.toContain(">3|");
    expect(hint).not.toContain(">4|");
  });

  it("ignores spacing and trailing newlines when comparing", () => {
    const hint = closestWindowHint(plan, "  ## Do now  \n1. alpha\n2. beta\n");
    expect(hint).toContain("3|## Do now");
    expect(hint).not.toContain(">");
  });

  it("points at the real region, not an unrelated line earlier in the file", () => {
    const tallied = `<!-- remaining-tally -->\n**Remaining:** AGENT 18\n<!-- /remaining-tally -->\n${plan}`;
    const hint = closestWindowHint(tallied, "## Do now\n1. alpha\n2. zeta");
    expect(hint).not.toContain("Remaining");
    expect(hint).toContain(">8|2. beta");
  });

  it("accepts a target line that is part of a file line, such as one missing its semicolon", () => {
    const code = "function f() {\n  const targetLine = 42;\n  return targetLine;\n}";
    const hint = closestWindowHint(code, "const targetLine = 42");
    expect(hint).toContain("2|  const targetLine = 42;");
    expect(hint).not.toContain(">");
  });

  it("returns nothing when no line of the file resembles the target", () => {
    expect(closestWindowHint(plan, "completely unrelated text here")).toBe("");
  });

  it("returns nothing for an empty target", () => {
    expect(closestWindowHint(plan, "\n  \n")).toBe("");
  });
});

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Rule R-11 (docs/IRIS_RULES.md): the rules and the tests cite each other. Every rule has a test that names it, every
// test that names a rule names one the document defines, and every test file a rule lists exists. A rule with no
// test is a wish, and a test that cites a missing rule is a dangling reference.

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const RULES_DOC = join(REPO, "docs", "IRIS_RULES.md");
const RULE_ID = /\bR-\d{2}\b/g;

function testFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) testFiles(full, out);
    else if (entry.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

const FILES = testFiles(join(REPO, "packages")).concat(testFiles(join(REPO, "apps")));
const TEXT = new Map(FILES.map((file) => [file, readFileSync(file, "utf8")]));
const DOC = readFileSync(RULES_DOC, "utf8");

/** Each rule: its id, and the body of its section (up to the next "### "). */
const RULES = DOC.split(/^### /m)
  .slice(1)
  .map((section) => ({ id: section.match(/^R-\d{2}/)?.[0] ?? "", body: section }))
  .filter((rule) => rule.id !== "");

describe("the rules document and the tests cite each other (R-11)", () => {
  it("defines each rule once", () => {
    const ids = RULES.map((r) => r.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every rule at least one test file that names it", () => {
    const uncited = RULES.filter(
      (rule) => ![...TEXT.values()].some((text) => new RegExp(`\\b${rule.id}\\b`).test(text)),
    ).map((rule) => rule.id);
    expect(uncited).toEqual([]);
  });

  it("names only rules the document defines in every test file", () => {
    const defined = new Set(RULES.map((r) => r.id));
    const dangling = new Set<string>();
    for (const text of TEXT.values()) {
      for (const id of text.match(RULE_ID) ?? []) if (!defined.has(id)) dangling.add(id);
    }
    expect([...dangling]).toEqual([]);
  });

  it("lists only test files that exist", () => {
    const existing = new Set([...TEXT.keys()].map((file) => basename(file)));
    const missing: string[] = [];
    for (const rule of RULES) {
      for (const match of rule.body.matchAll(/`([\w.-]+\.test\.ts)`/g)) {
        if (!existing.has(match[1]!)) missing.push(`${rule.id}: ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

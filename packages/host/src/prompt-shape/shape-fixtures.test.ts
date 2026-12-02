import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { familyOf } from "./family.js";
import { shapePrompt } from "./shape.js";

type Fixture = {
  name: string;
  family: string;
  model: string;
  verifyCommands: string[];
  text: string;
  changed: boolean;
  placement?: "before" | "after";
  added?: string[];
  contains?: string[];
  absent?: string[];
};

const FIXTURES = JSON.parse(
  readFileSync(new URL("../../../router/test/fixtures/prompt-shape.json", import.meta.url), "utf8"),
) as { cases: Fixture[] };

describe("prompt-shape fixtures", () => {
  it.each(FIXTURES.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(familyOf(c.model)).toBe(c.family);
    const r = shapePrompt(c.text, familyOf(c.model), c.verifyCommands);
    expect(r.record.changed).toBe(c.changed);
    if (!c.changed) {
      expect(r.text).toBe(c.text);
      return;
    }
    // The user's words are always in the sent text, untouched.
    expect(r.text).toContain(c.text.trim());
    if (c.placement === "after") expect(r.text.startsWith(c.text.trim())).toBe(true);
    if (c.placement === "before") expect(r.text.endsWith(c.text.trim())).toBe(true);
    expect(r.record.added).toEqual(c.added);
    for (const s of c.contains ?? []) expect(r.text).toContain(s);
    for (const s of c.absent ?? []) expect(r.text).not.toContain(s);
  });
});

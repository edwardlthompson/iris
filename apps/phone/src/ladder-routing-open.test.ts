import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ROUTING_CATEGORY } from "../www/ladder-view.js";

const here = dirname(fileURLToPath(import.meta.url));
const ladder = readFileSync(resolve(here, "../www/ladder-view.js"), "utf8");

describe("model ladder can open on a given category", () => {
  it("exports the routing category value the menu item passes", () => {
    expect(ROUTING_CATEGORY).toBe("routing");
  });

  it("open() takes an optional category and applies it before the chart loads", () => {
    const start = ladder.indexOf("  function open(");
    expect(start).toBeGreaterThan(-1);
    const body = ladder.slice(start, ladder.indexOf("\n  function close(", start));
    expect(body).toMatch(/function open\(opts = \{\}\)/);
    const applied = body.indexOf('typeof opts.category === "string"');
    expect(applied).toBeGreaterThan(-1);
    expect(applied).toBeLessThan(body.indexOf("void loadCategory(category)"));
  });

  it("returns open with the same overlay API as before", () => {
    expect(ladder).toMatch(/return \{ open, close, refresh, isOpen/);
  });
});

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const ladder = readFileSync(resolve(here, "../www/ladder-view.js"), "utf8");

// The Save PNG export body, from its declaration up to the next top-level helper.
const sharePngBody = (() => {
  const start = ladder.indexOf("async function sharePng()");
  expect(start).toBeGreaterThan(-1);
  const end = ladder.indexOf("\n  }\n", start);
  return ladder.slice(start, end);
})();

describe("Save PNG export", () => {
  it("never references the undefined BAND_DEFS identifier (crash: BAND_DEFS is not defined)", () => {
    expect(ladder).not.toMatch(/\bBAND_DEFS\b/);
    expect(sharePngBody).not.toMatch(/\bBAND_DEFS\b/);
  });

  it("takes its performance legend from activeBands(), like the on-screen legend", () => {
    expect(sharePngBody).toMatch(/\[\.\.\.activeBands\(\)\]\.reverse\(\)/);
  });
});

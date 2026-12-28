import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const bootPath = join(dirname(fileURLToPath(import.meta.url)), "../www/boot.js");

describe("boot.js undeclared reference guard", () => {
  it("contains no references to removed/undeclared globals promptBox, feedEl, or nativePlugin", () => {
    const src = readFileSync(bootPath, "utf8");
    expect(src).not.toMatch(/\bpromptBox\b/);
    expect(src).not.toMatch(/\bfeedEl\b/);
    expect(src).not.toMatch(/\bnativePlugin\s*\(/);
    expect(src).toMatch(/const\s+promptEl\s*=\s*document\.getElementById\("text"\)/);
  });
});

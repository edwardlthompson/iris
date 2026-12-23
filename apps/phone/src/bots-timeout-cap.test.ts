import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("schedule timeout field", () => {
  it("accepts up to an hour, so a sweep over every repo can finish in one run", () => {
    const src = readFileSync(join(www, "bots-tab-form.js"), "utf8");
    expect(src).toContain('id="btTimeoutSec" type="number" min="30" max="3600"');
    expect(src).not.toContain('id="btTimeoutSec" type="number" min="30" max="900"');
  });
});

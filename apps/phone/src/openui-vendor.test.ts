import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { UI_VERSION } from "../www/app-version.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const vendor = join(www, "vendor", "openui");
const sw = readFileSync(join(www, "sw.js"), "utf8");

describe("OpenUI vendored bundle & offline SW cache (S87-17)", () => {
  it("pins both OpenUI assets with matching SHA-256 checksums and MIT license", () => {
    expect(existsSync(join(vendor, "LICENSE"))).toBe(true);
    const sums = readFileSync(join(vendor, "SHA256SUMS.txt"), "utf8")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    expect(sums).toHaveLength(2);
    for (const line of sums) {
      const [expected, file] = line.trim().split(/\s+/);
      const buf = readFileSync(join(vendor, file!));
      const actual = createHash("sha256").update(buf).digest("hex");
      expect(actual).toBe(expected);
      expect(statSync(join(vendor, file!)).size).toBeGreaterThan(0);
    }
  });

  it("includes both vendored files in sw.js shell cache matching UI_VERSION", () => {
    expect(sw).toContain(`const CACHE = "iris-shell-v${UI_VERSION}";`);
    expect(sw).toContain('"./vendor/openui/openui-bundle.min.js"');
    expect(sw).toContain('"./vendor/openui/openui-styles.css"');
  });

  it("keeps cold-start boot independent of external network CDN requests", () => {
    const html = readFileSync(join(www, "index.html"), "utf8");
    expect(html).not.toMatch(/cdn\.jsdelivr\.net|unpkg\.com.*openui/i);
  });
});

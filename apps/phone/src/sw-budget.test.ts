import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const wwwDir = resolve(dirname(fileURLToPath(import.meta.url)), "../www");

/** Workbox-aligned offline Service Worker precache asset budget check (INSP-36). */
describe("sw precache asset budget (INSP-36)", () => {
  it("tracks shell asset count and enforces total uncompressed budget (<= 12 MiB)", () => {
    const swPath = resolve(wwwDir, "sw.js");
    const sw = readFileSync(swPath, "utf8");
    const match = /const\s+ASSETS\s*=\s*\[([\s\S]*?)\];/.exec(sw);
    expect(match).not.toBeNull();
    const assets = [...(match?.[1] ?? "").matchAll(/["'](\.\/[^"']+)["']/g)].map((m) => m[1]!);
    let totalBytes = 0;
    let missing = 0;
    for (const rel of assets) {
      const full = resolve(wwwDir, rel.replace(/^\.\//, ""));
      if (!existsSync(full)) {
        missing += 1;
        continue;
      }
      totalBytes += statSync(full).size;
    }
    expect(missing).toBe(0);
    expect(totalBytes).toBeLessThanOrEqual(12 * 1024 * 1024);
  });
});

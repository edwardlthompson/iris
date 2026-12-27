import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { UI_VERSION } from "../www/app-version.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const sw = readFileSync(join(www, "sw.js"), "utf8");

/** The strings in the ASSETS array of sw.js, without their "./" prefix. */
function precached(): Set<string> {
  const block = /const ASSETS = \[([\s\S]*?)\];/.exec(sw)?.[1] ?? "";
  return new Set([...block.matchAll(/"\.\/([^"]+)"/g)].map((m) => m[1]));
}

/** The local files a page or module loads: its script and stylesheet links, and its relative imports. */
function localRefs(file: string): string[] {
  const src = readFileSync(join(www, file), "utf8");
  const refs = [...src.matchAll(/\b(?:href|src)="\.\/([^"]+)"/g)].map((m) =>
    m[1].replace(/\?.*$/, ""),
  );
  const imports = [...src.matchAll(/\bfrom\s+"(\.\/[^"]+)"|\bimport\s+"(\.\/[^"]+)"/g)].map(
    (m) => m[1] ?? m[2],
  );
  return [
    ...refs,
    ...imports.map((spec) =>
      relative(www, join(www, dirname(file), spec.replace(/\?.*$/, ""))).replaceAll("\\", "/"),
    ),
  ];
}

/** Every local file the page loads, following imports from index.html and boot.js to the end. */
function pageFiles(): Set<string> {
  const seen = new Set<string>();
  const queue = ["index.html", "boot.js"];
  while (queue.length) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    if (file.endsWith(".js") || file.endsWith(".html")) queue.push(...localRefs(file));
  }
  return seen;
}

describe("the service worker caches what the page loads", () => {
  it("caches every local script and stylesheet the page loads, so the shell works offline", () => {
    const cached = precached();
    const missing = [...pageFiles()].filter((f) => /\.(js|css)$/.test(f) && !cached.has(f));
    expect(missing).toEqual([]);
  });

  it("caches the Sprint 22 and Sprint 23 modules", () => {
    const cached = precached();
    for (const file of [
      "live-filter.js",
      "follow-scroll.js",
      "desktop-permissions.js",
      "wake-lock.js",
    ]) {
      expect(cached.has(file)).toBe(true);
    }
  });

  it("caches the Sprint 24 modules", () => {
    const cached = precached();
    for (const file of ["rung-walk.js", "haptics.js"]) {
      expect(cached.has(file)).toBe(true);
    }
  });

  it("caches the Sprint 26 module that reads the sealed tunnel address", () => {
    expect(precached().has("tunnel-address.js")).toBe(true);
  });

  it("caches the Sprint 28 release celebration modules", () => {
    const cached = precached();
    expect(precached().has("notify-text.js")).toBe(true);
    for (const file of ["celebrate.js", "celebrate-logic.js"]) {
      expect(cached.has(file)).toBe(true);
    }
  });

  it("caches the Sprint 28 frontier ladder modules", () => {
    const cached = precached();
    for (const file of ["ladder-data.js", "ladder-model.js", "ladder-view.js"]) {
      expect(cached.has(file)).toBe(true);
    }
  });

  it("keeps the shell cache name in lockstep with UI_VERSION", () => {
    expect(UI_VERSION).toBeGreaterThanOrEqual(100);
    expect(sw).toContain(`const CACHE = "iris-shell-v${UI_VERSION}";`);
  });

  it("reads the shell past the browser's HTTP cache, so an in-place app update is never served stale", () => {
    // A stale app-version.js would keep the old version number on the phone after an update.
    // Scripts, styles, HTML and JSON are not answered by this worker at all: the browser revalidates them with the server's
    // no-cache and ETag headers, so they are never served stale (sw.js, fetch handler).
    expect(sw).toContain('/\\.(js|css|html|json)$/.test(path)');
    expect(sw).toContain('new Request(url, { cache: "reload" })');
    expect(sw).toContain("cache.addAll(ASSETS.map(fresh))");
  });

  it("caches OpenUI assets and falls back to Cache Storage when offline", () => {
    const cached = precached();
    for (const file of [
      "vendor/openui/openui-bundle.min.js",
      "vendor/openui/openui-styles.css",
      "openui-island.js",
      "openui-actions.js",
    ]) {
      expect(cached.has(file)).toBe(true);
    }
    expect(sw).toMatch(
      /fetch\(req, \{ cache: "no-cache" \}\)[\s\S]*?\.catch\([\s\S]*?caches\.match\(req, \{ ignoreSearch: true \}\)/,
    );
  });
});

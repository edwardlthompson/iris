// @vitest-environment happy-dom
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderUsageBar } from "../www/tools-ui.js";
import {
  LAST_USAGE_KEY,
  hasVisibleUsageProducts,
  loadCachedUsage,
  saveCachedUsage,
  summarizeUsageMeters,
} from "../www/usage-cache.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("phone/desktop #usageBar permanent visibility contract (#94)", () => {
  it("keeps #usageBar mounted inside #composerDock in index.html", () => {
    const html = readFileSync(join(www, "index.html"), "utf8");
    expect(html).toMatch(/<div id="composerDock">[\s\S]*?<div id="usageBar"[^>]*><\/div>/);
  });

  it("never hides #usageBar:not([hidden]) or #composerDock in any stylesheet, layout mode, or theme", () => {
    const cssDir = join(www, "css");
    const files = readdirSync(cssDir).filter((f) => f.endsWith(".css"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const css = readFileSync(join(cssDir, f), "utf8");
      // Only #usageBar[hidden] or pseudo-elements (::-webkit-scrollbar) may use display: none.
      const rules = css.match(/#usageBar(?![\w-[:])[^{]*\{[^}]*\}/g) ?? [];
      for (const rule of rules) {
        expect(rule, `${f}: ${rule}`).not.toMatch(/display\s*:\s*none/i);
      }
      const dockRules = css.match(/#composerDock[^{]*\{[^}]*\}/g) ?? [];
      for (const rule of dockRules) {
        expect(rule, `${f}: ${rule}`).not.toMatch(/display\s*:\s*none/i);
      }
    }
  });

  it("persists and hydrates iris.lastUsage across restarts, marking older entries stale honestly", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    const sample = {
      mode: "left",
      source: "chip",
      products: [
        { id: "cursor", program: "cursor", label: "Grok Build", name: "Grok Build", d7Left: 78 },
        {
          id: "venice",
          program: "venice",
          label: "Venice",
          name: "Venice",
          d7Left: 92,
          remainingUsd: 46,
        },
      ],
    };
    expect(hasVisibleUsageProducts(sample)).toBe(true);
    expect(saveCachedUsage(storage, sample, 1_000_000)).toBe(true);
    expect(map.has(LAST_USAGE_KEY)).toBe(true);

    const fresh = loadCachedUsage(storage, 1_030_000);
    expect(fresh?.products).toHaveLength(2);
    expect(fresh?.products[0]?.stale).toBeUndefined();

    const aged = loadCachedUsage(storage, 1_300_000);
    expect(aged?.products).toHaveLength(2);
    expect(aged?.products[0]?.stale).toBe(true);
    expect(aged?.products[0]?.asOf).toBe(1_000_000);
    expect(summarizeUsageMeters(aged)).toBe("2 active");
  });

  it("renders quota rings when products exist AND renders a visible fallback chip when paired with null/error usage", () => {
    const el = document.createElement("div");
    el.hidden = true;

    // Unpaired cold state before any host connection stays quiet
    renderUsageBar(el, null, { paired: false });
    expect(el.hidden).toBe(true);

    // Paired state with null usage MUST NOT hide #usageBar — renders Syncing fallback chip
    let opened = 0;
    renderUsageBar(el, null, {
      paired: true,
      onOpen: () => {
        opened += 1;
      },
    });
    expect(el.hidden).toBe(false);
    expect(el.innerHTML).toContain("uFallback");
    expect(el.innerHTML).toContain("Syncing");

    // Error state renders Tap to retry chip
    renderUsageBar(el, null, { paired: true, statusError: "spawn EINVAL" });
    expect(el.hidden).toBe(false);
    expect(el.innerHTML).toContain("Tap to retry");

    // Live usage renders all product chips with rings and numbers
    renderUsageBar(
      el,
      {
        products: [
          {
            id: "cursor",
            program: "cursor",
            label: "Grok Build",
            name: "Grok Build",
            h5Left: 90,
            d7Left: 74,
          },
          {
            id: "claude",
            program: "claude",
            label: "Claude Code",
            name: "Claude Code",
            h5Left: 82,
            d7Left: 61,
          },
          {
            id: "venice",
            program: "venice",
            label: "Venice",
            name: "Venice",
            d7Left: 88,
            remainingUsd: 44,
          },
          {
            id: "agy-gemini",
            program: "antigravity",
            label: "Gemini",
            name: "Antigravity · Gemini",
            h5Left: 95,
            d7Left: 85,
          },
        ],
      },
      {
        paired: true,
        onOpen: () => {
          opened += 1;
        },
      },
    );
    expect(el.hidden).toBe(false);
    const chips = el.querySelectorAll("[data-usage-chip]");
    expect(chips.length).toBe(4);
    (chips[0] as HTMLElement).click();
    expect(opened).toBe(1);
  });

  it("exposes Usage meters directly in Settings -> Models and wires it in boot.js", () => {
    const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    expect(settings).toContain('["Usage meters", "live quota rings and reset windows", "models"');
    expect(settings).toContain('"usage-meters": o.onUsageMeters');
    expect(boot).toContain("onUsageMeters: () => openUsageMetersSheet()");
    expect(boot).toContain("loadCachedUsage(localStorage)");
  });
});

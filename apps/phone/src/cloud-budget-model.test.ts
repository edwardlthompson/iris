// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CLOUD_CAP_STORAGE_KEY,
  NEAR_CAP_PCT,
  cleanDailyCap,
  cloudPathMeters,
  cloudSpendState,
  pathLabel,
  loadCloudDailyCap,
  saveCloudDailyCap,
  stopAndSwitchNotice,
} from "../www/cloud-budget-model.js";
import { budgetSectionHtml } from "../www/costs-sheet.js";

// BUILD_PLAN #30. Per-path meters, the near-cap notice with stop-and-switch, and an optional daily cloud spend cap.
// Pure logic, no DOM.

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
}

const brokenStorage = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("blocked");
  },
  removeItem() {
    throw new Error("blocked");
  },
};

describe("daily cloud cap", () => {
  it("is off unless a positive number is given", () => {
    expect(cleanDailyCap(undefined)).toBeNull();
    expect(cleanDailyCap(null)).toBeNull();
    expect(cleanDailyCap(0)).toBeNull();
    expect(cleanDailyCap(-2)).toBeNull();
    expect(cleanDailyCap("abc")).toBeNull();
    expect(cleanDailyCap("12.5")).toBe(12.5);
  });

  it("reads and saves through a Storage-like object, and removes the key when the cap is off", () => {
    const storage = memoryStorage();
    expect(loadCloudDailyCap(storage)).toBeNull();
    expect(saveCloudDailyCap(storage, 5)).toBe(5);
    expect(loadCloudDailyCap(storage)).toBe(5);
    expect(saveCloudDailyCap(storage, 0)).toBeNull();
    expect(storage.store.has(CLOUD_CAP_STORAGE_KEY)).toBe(false);
  });

  it("keeps working when storage throws: no cap is read, and the cap still applies for the session", () => {
    expect(loadCloudDailyCap(brokenStorage)).toBeNull();
    expect(saveCloudDailyCap(brokenStorage, 5)).toBe(5);
  });
});

describe("cloud spend state", () => {
  it("reports the share of the daily cap used, and whether it is near or spent", () => {
    expect(cloudSpendState({ spentUsd: 2, capUsd: 10 })).toEqual({
      pct: 20,
      remainingUsd: 8,
      state: "ok",
    });
    expect(cloudSpendState({ spentUsd: 8.5, capUsd: 10 })).toEqual({
      pct: 85,
      remainingUsd: 1.5,
      state: "near",
    });
    expect(cloudSpendState({ spentUsd: 10, capUsd: 10 })).toEqual({
      pct: 100,
      remainingUsd: 0,
      state: "spent",
    });
    expect(cloudSpendState({ spentUsd: 12, capUsd: 10 })).toEqual({
      pct: 100,
      remainingUsd: 0,
      state: "spent",
    });
  });

  it("has no share and no state without a cap", () => {
    expect(cloudSpendState({ spentUsd: 3, capUsd: null })).toEqual({
      pct: null,
      remainingUsd: null,
      state: "ok",
    });
    expect(NEAR_CAP_PCT).toBe(80);
  });
});

describe("per-path meters", () => {
  const paths = [
    { id: "pool:a", label: "Alpha", usd: 4, tokens: 1000 },
    { id: "pool:b", label: "Beta", usd: 1, tokens: 300 },
  ];

  it("gives each path its share of the cap, and its share of the spend", () => {
    const [a, b] = cloudPathMeters(paths, 10);
    expect(a).toMatchObject({ id: "pool:a", label: "Alpha", tokens: 1000, usd: 4, pct: 40 });
    expect(b).toMatchObject({ id: "pool:b", pct: 10 });
    expect(a!.sharePct).toBe(80);
    expect(b!.sharePct).toBe(20);
  });

  it("has no cap percentage when no cap is set, but keeps the spend share", () => {
    const [a] = cloudPathMeters(paths, null);
    expect(a!.pct).toBeNull();
    expect(a!.sharePct).toBe(80);
  });

  it("gives an empty list with no paths, and a zero share when nothing was spent", () => {
    expect(cloudPathMeters([], 10)).toEqual([]);
    const [a] = cloudPathMeters([{ id: "pool:z", label: "Zero", usd: 0, tokens: 0 }], 10);
    expect(a!.sharePct).toBe(0);
  });
});

describe("path labels", () => {
  it("drops the pool prefix from a model id, and keeps a given label", () => {
    expect(pathLabel("pool:venice/alpha")).toBe("venice/alpha");
    expect(pathLabel("claude:sonnet")).toBe("claude:sonnet");
    expect(pathLabel(undefined)).toBe("");
    const [a] = cloudPathMeters([{ id: "pool:venice/alpha", usd: 1, tokens: 5 }], 10);
    expect(a!.label).toBe("venice/alpha");
    const [b] = cloudPathMeters([{ id: "pool:x/y", label: "Named", usd: 1, tokens: 5 }], 10);
    expect(b!.label).toBe("Named");
  });
});

describe("stop and switch", () => {
  it("shows nothing while the cap is not near", () => {
    expect(stopAndSwitchNotice({ spentUsd: 5, capUsd: 10 })).toEqual({ show: false });
    expect(stopAndSwitchNotice({ spentUsd: 5, capUsd: null })).toEqual({ show: false });
  });

  it("offers Stop and a switch to Local once the cap is near", () => {
    const near = stopAndSwitchNotice({ spentUsd: 8.5, capUsd: 10 });
    expect(near.show).toBe(true);
    expect(near.switchTo).toBe("local");
    expect(near.text).toMatch(/85%/);
    expect(near.text).toMatch(/\$8\.50/);
  });

  it("names the reset at midnight once the cap is spent, with no time zone in the text", () => {
    const text = stopAndSwitchNotice({ spentUsd: 10, capUsd: 10 }).text;
    expect(text).toMatch(/midnight/);
    expect(text).not.toMatch(/UTC/);
  });

  it("says the cap is spent and still offers the switch to Local", () => {
    const spent = stopAndSwitchNotice({ spentUsd: 10, capUsd: 10 });
    expect(spent.show).toBe(true);
    expect(spent.text).toMatch(/spent/i);
    expect(spent.switchTo).toBe("local");
  });
});

describe("cloud section of the Budget tab", () => {
  const paths = [
    { id: "pool:venice/alpha", usd: 4, tokens: 1000 },
    { id: "pool:venice/beta", usd: 1, tokens: 300 },
  ];

  it("shows today's cloud spend against the cap, with one meter per path", () => {
    const html = budgetSectionHtml({ cloudToday: { spentUsd: 5, paths } }, null, {
      capUsd: 10,
      modeOn: true,
    });
    expect(html).toContain('<div class="uxSectionHead">Cloud today</div>');
    expect(html).toContain("<b>Cloud today</b> $5.00 of $10 (50%)");
    expect(html).toContain("<b>venice/alpha</b> $4.00 · 1,000 tokens · 40% of cap");
    expect(html).toContain("<b>venice/beta</b> $1.00 · 300 tokens · 10% of cap");
  });

  it("offers the daily cap buttons and marks the saved one", () => {
    const html = budgetSectionHtml({ cloudToday: { spentUsd: 0, paths: [] } }, null, {
      capUsd: 10,
      modeOn: true,
    });
    for (const n of [0, 1, 5, 10, 25]) expect(html).toContain(`data-cloud-cap="${n}"`);
    expect(html).toContain('class="opt uxInlineBtn on" data-cloud-cap="10"');
    expect(html).toContain('class="opt uxInlineBtn" data-cloud-cap="0"');
  });

  it("says there is no daily cap and marks No cap when none is set", () => {
    const html = budgetSectionHtml({ cloudToday: { spentUsd: 0, paths: [] } }, null, {
      capUsd: null,
      modeOn: true,
    });
    expect(html).toContain("<b>Cloud today</b> $0.00 · no daily cap");
    expect(html).toContain("No cloud spend today.");
    expect(html).toContain('class="opt uxInlineBtn on" data-cloud-cap="0"');
  });

  it("shows the near-cap notice with Switch to Local only while Cloud mode is on", () => {
    const on = budgetSectionHtml({ cloudToday: { spentUsd: 8.5, paths } }, null, {
      capUsd: 10,
      modeOn: true,
    });
    expect(on).toContain("85% of today's cloud cap is used");
    expect(on).toContain("data-cloud-local");
    const off = budgetSectionHtml({ cloudToday: { spentUsd: 8.5, paths } }, null, {
      capUsd: 10,
      modeOn: false,
    });
    expect(off).not.toContain("data-cloud-local");
  });
});

describe("cloud cap wiring", () => {
  const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
  const boot = readFileSync(join(www, "boot.js"), "utf8");
  const indexHtml = readFileSync(join(www, "index.html"), "utf8");
  const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");

  it("reads the cap for each cloud prompt, and repaints the costs sheet and notice from it", () => {
    expect(boot).toContain(
      'cloud: { capUsd: loadCloudDailyCap(localStorage), modeOn: cloudMode === "cloud" },',
    );
    expect(boot).toContain("onCloudCap: (capUsd) => {");
    expect(boot).toContain("onCloudLocal: () => {");
    expect(boot).toContain("cloudPromptFields(cloudMode, loadCloudDailyCap(localStorage))");
    expect(boot).toContain('getElementById("cloudCapSwitch")');
  });

  it("asks for the budget again after each cloud turn, and when a budget summary arrives", () => {
    // boot.js is saved with CRLF line endings, so the patterns allow \r\n.
    expect(boot).toMatch(/lastBudgetSummary = msg;\r?\n\s*renderCloudCapNotice\(\);/);
    expect(boot).toMatch(
      /if \(cloudMode === "cloud"\) ws\?\.send\(JSON\.stringify\(\{ type: "budget_get" \}\)\);/,
    );
  });

  it("sends Cloud mode with image requests, so a picture runs on a cloud engine", () => {
    expect(boot).toContain("cloudImageFields(cloudMode, loadCloudDailyCap(localStorage))");
    expect(boot).toContain("image_generate");
  });

  it("has the notice banner in index.html, hidden by its own rule until it is needed", () => {
    expect(indexHtml).toContain('id="cloudCapBanner"');
    expect(indexHtml).toContain('id="cloudCapText"');
    expect(indexHtml).toContain('id="cloudCapSwitch"');
    expect(css).toContain(".cloudCapBanner[hidden] { display: none; }");
  });
});

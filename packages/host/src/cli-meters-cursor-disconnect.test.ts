import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { UsageResult } from "@iris/usage";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyCliMeters, cursorAccountBase } from "./cli-meters.js";
import { setLegDisconnected } from "./leg-disconnect.js";

/**
 * A disconnected Cursor leg keeps no meter on the usage bar, the same way a disconnected Grok Build leg keeps none.
 */

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-cursor-meter-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

const now = Date.UTC(2026, 11, 25, 14, 0);
const quota = {
  ok: true,
  product: "cursor",
  method: "test",
  at: now,
  h5Left: 80,
  d7Left: 60,
  reset7d: "period",
} as UsageResult;

function barProductIds(): string[] {
  const usage = cursorAccountBase(null, quota);
  applyCliMeters({
    usage,
    live: null,
    cursorReady: true,
    antigravityReady: false,
    grokReady: false,
    antiProducts: [],
    cursorQuota: quota,
    now,
  });
  return usage.products.map((p) => p.id);
}

describe("Cursor meter on the usage bar", () => {
  it("drops the Cursor meter while the Cursor leg is disconnected", () => {
    setLegDisconnected("cursor", true);
    expect(barProductIds()).not.toContain("cursor");
  });

  it("keeps the Cursor meter while the Cursor leg is connected", () => {
    expect(barProductIds()).toContain("cursor");
  });
});

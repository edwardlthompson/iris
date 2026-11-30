import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { UsageProduct, UsageSnapshot } from "@iris/adapter-cursor";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AgQuotaResult } from "./antigravity-quota.js";
import { applyCliMeters } from "./cli-meters.js";
import { setCliLimitSource, setCliUsageReader } from "./cli-leg-shared.js";

const HOUR = 60 * 60_000;
const now = Date.UTC(2026, 10, 29, 16, 0);
let dir = "";

const cursorStub = (): UsageProduct => ({
  id: "cursor",
  program: "cursor",
  label: "Cursor",
  name: "Cursor",
  models: "stub",
  h5Left: 0,
  d7Left: 0,
  reset5h: "5h",
  reset7d: "period",
  h5Disabled: false,
});

function snapshot(products: UsageProduct[] = [cursorStub()]): UsageSnapshot {
  return { mode: "left", source: "stub", products };
}

function apply(
  usage: UsageSnapshot,
  over: Partial<Parameters<typeof applyCliMeters>[0]> = {},
): UsageSnapshot {
  applyCliMeters({
    usage,
    live: null,
    cursorReady: true,
    antigravityReady: false,
    grokReady: false,
    antiProducts: [],
    now,
    ...over,
  });
  return usage;
}

describe("applyCliMeters", () => {
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-meters-"));
    process.env.IRIS_HOME = dir;
    setCliUsageReader(() => ({ turns: 0, tokens: 0, costUsd: 0 }));
    setCliLimitSource(() => null);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("gives Cursor no figure while its app is closed, and says what Iris knows", () => {
    const cursor = apply(snapshot()).products[0]!;
    expect(cursor.d7Left).toBeNull();
    expect(cursor.stale).toBeFalsy();
    expect(cursor.models).toMatch(/Remaining not reported by the CLI\./);
    expect(cursor.models).toMatch(/Iris ran no turns in the last 5 h/);
  });

  it("keeps the last reading Cursor's open app showed, and marks it old once the app closes", () => {
    const open = snapshot([{ ...cursorStub(), d7Left: 70, models: "From Usage chip" }]);
    const live = apply(open, { live: open }).products[0]!;
    expect(live).toMatchObject({ d7Left: 70, stale: false });
    expect(live.models).toMatch(/^Live from the open app: 7 d 70% left\./);

    const closed = apply(snapshot(), { now: now + 2 * HOUR }).products[0]!;
    expect(closed).toMatchObject({ d7Left: 70, stale: true });
    expect(closed.models).toMatch(/^Last seen 7 d 70% left, at /);
  });

  it("prefers a headless Cursor account reading over a closed app", () => {
    const usage = apply(snapshot(), {
      cursorQuota: {
        ok: true,
        product: "cursor",
        method: "state.vscdb",
        at: now,
        email: null,
        h5Left: null,
        d7Left: 64,
        reset5h: null,
        reset7d: "period",
        credits: null,
        detail: null,
      },
    });
    const cursor = usage.products[0]!;
    expect(cursor).toMatchObject({ d7Left: 64, stale: false });
    expect(cursor.models).toMatch(/^Live from Cursor account: 7 d 64% left\./);
  });

  it("adds a meter for each connected command-line leg, and none for a leg that is not connected", () => {
    const usage = apply(snapshot(), { antigravityReady: true, grokReady: false });
    const ids = usage.products.map((p) => p.id);
    expect(ids).toContain("agy-cli");
    expect(ids).not.toContain("grok-cli");
    const agy = usage.products.find((p) => p.id === "agy-cli")!;
    expect(agy).toMatchObject({ program: "antigravity-cli", label: "Antigravity", d7Left: null });
  });

  it("counts what Iris ran for each leg, and names a parked leg", () => {
    setCliUsageReader((leg) =>
      leg === "grok"
        ? { turns: 2, tokens: 1500, costUsd: 0.1 }
        : { turns: 0, tokens: 0, costUsd: 0 },
    );
    setCliLimitSource((leg) => (leg === "grok" ? { kind: "exhausted", until: now + HOUR } : null));
    const usage = apply(snapshot(), { grokReady: true });
    const grok = usage.products.find((p) => p.id === "grok-cli")!;
    expect(grok.models).toMatch(/Iris ran 2 turns, 1\.5k tokens in the last 5 h/);
    expect(grok.models).toMatch(/Parked after a plan limit; tries again at /);
    setCliUsageReader(() => ({ turns: 0, tokens: 0, costUsd: 0 }));
    setCliLimitSource(() => null);
  });

  describe("with Antigravity's own reading", () => {
    const quotaOk = (): AgQuotaResult => ({
      ok: true,
      quota: {
        at: now - 60_000,
        credits: 0,
        groups: [
          {
            id: "agy-gemini",
            label: "Gemini",
            h5Left: 98.99,
            d7Left: 65.64,
            reset5h: "4h 41m",
            reset7d: "3d 9h",
          },
          {
            id: "agy-claude",
            label: "Claude/GPT",
            h5Left: 59.8,
            d7Left: 29.9,
            reset5h: "38m",
            reset7d: "5d 13h",
          },
        ],
      },
    });
    const dial = (id: string): UsageProduct => ({
      ...cursorStub(),
      id,
      program: "antigravity",
      label: "Antigravity",
      name: "Antigravity · Gemini 4 Neon",
      models: "From the open app",
      h5Left: 99,
      d7Left: 66,
      reset5h: "4h",
      reset7d: "3d",
    });

    it("shows one meter per model family from the CLI, and hides the open app's dials", () => {
      const window = dial("ag-gemini4neon");
      const usage = apply(snapshot([cursorStub(), window]), {
        antigravityReady: true,
        agyQuota: quotaOk(),
        antiProducts: [window],
      });
      const byId = new Map(usage.products.map((p) => [p.id, p]));
      expect(byId.has("agy-cli")).toBe(false);
      expect(byId.get("ag-gemini4neon")?.hidden).toBe(true);
      expect(byId.get("agy-gemini")).toMatchObject({
        program: "antigravity-cli",
        label: "Antigravity",
        name: "Antigravity · Gemini",
        h5Left: 98.99,
        d7Left: 65.64,
        reset5h: "4h 41m",
        reset7d: "3d 9h",
        h5Disabled: false,
        stale: false,
      });
      expect(byId.get("agy-claude")).toMatchObject({
        name: "Antigravity · Claude/GPT",
        h5Left: 59.8,
      });
    });

    it("keeps the open app's dials, and shows no official meter, when the official reading failed", () => {
      const window = dial("ag-gemini4neon");
      const usage = apply(snapshot([cursorStub(), window]), {
        antigravityReady: true,
        agyQuota: { ok: false, reason: "the usage command could not run", at: now },
        antiProducts: [window],
      });
      const ids = usage.products.map((p) => p.id);
      expect(usage.products.find((p) => p.id === "ag-gemini4neon")?.hidden).toBeFalsy();
      expect(ids).toContain("agy-cli");
      expect(ids).not.toContain("agy-gemini");
    });

    it("shows no official meter while the CLI is not ready", () => {
      const usage = apply(snapshot(), { antigravityReady: false, agyQuota: quotaOk() });
      expect(usage.products.map((p) => p.id)).not.toContain("agy-gemini");
    });
  });
});

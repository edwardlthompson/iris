import type { UsageResult } from "@iris/usage";
import { describe, expect, it } from "vitest";
import { applyCliMeters, CURSOR_ACCOUNT_LABEL, cursorAccountBase } from "./cli-meters.js";

const now = Date.UTC(2026, 10, 29, 16, 0);

describe("cursorAccountBase", () => {
  it("keeps the Cursor name when the account read fails, and adds no second dial", () => {
    const failed = {
      ok: false,
      product: "cursor",
      method: "test",
      at: now,
      reason: "offline",
    } as UsageResult;
    const base = cursorAccountBase(null, failed);
    expect(base.products).toHaveLength(1);
    expect(base.products[0]).toMatchObject({
      id: "cursor",
      program: "cursor",
      label: CURSOR_ACCOUNT_LABEL,
      name: CURSOR_ACCOUNT_LABEL,
    });
    expect(base.products.some((p) => p.label === "Grok Build")).toBe(false);
  });

  it("keeps the Cursor name and the account's figures when the read works", () => {
    const ok = {
      ok: true,
      product: "cursor",
      method: "test",
      at: now,
      email: null,
      h5Left: null,
      d7Left: 29,
      reset5h: null,
      reset7d: "period",
      credits: null,
      detail: "",
    } as UsageResult;
    const base = cursorAccountBase(null, ok);
    expect(base.products[0]).toMatchObject({
      label: CURSOR_ACCOUNT_LABEL,
      d7Left: 29,
      h5Disabled: true,
      models: "From Cursor account",
    });
  });

  it("gives back a live reading as it is", () => {
    const live = {
      mode: "left" as const,
      source: "chip" as const,
      products: [
        {
          id: "cursor",
          program: "cursor",
          label: "Cursor",
          name: "Cursor",
          models: "From Usage chip",
          h5Left: null,
          d7Left: 40,
          reset7d: "period",
          h5Disabled: true,
        },
      ],
    };
    expect(cursorAccountBase(live, null)).toBe(live);
  });

  it("gives the Grok CLI meter its own dial name, so two dials never share the Grok Build name", () => {
    const ok = {
      ok: true,
      product: "cursor",
      method: "test",
      at: now,
      email: null,
      h5Left: null,
      d7Left: 29,
      reset5h: null,
      reset7d: "period",
      credits: null,
      detail: "",
    } as UsageResult;
    const usage = cursorAccountBase(null, ok);
    applyCliMeters({
      usage,
      live: null,
      cursorReady: true,
      antigravityReady: false,
      grokReady: true,
      antiProducts: [],
      cursorQuota: ok,
      grokQuota: null,
      now,
    });
    expect(usage.products.find((p) => p.id === "grok-cli")?.label).toBe("Grok CLI");
    const labels = usage.products.map((p) => p.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

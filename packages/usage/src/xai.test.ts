import { describe, expect, it } from "vitest";
import { centsFromPrepaidTotal, parseXaiBalance } from "./xai.js";

describe("centsFromPrepaidTotal", () => {
  it("takes the absolute ledger value", () => {
    expect(centsFromPrepaidTotal("-1000")).toBe(1000);
    expect(centsFromPrepaidTotal("250")).toBe(250);
    expect(centsFromPrepaidTotal(undefined)).toBeNull();
  });
});

describe("parseXaiBalance", () => {
  it("reports dollars from prepaid total", () => {
    const r = parseXaiBalance({ total: { val: "-2500" } }, 1, "management");
    expect(r).toMatchObject({
      ok: true,
      product: "grok",
      method: "management",
      credits: 25,
    });
    if (r.ok) expect(r.detail).toMatch(/\$25\.00/);
  });

  it("errors when total is missing", () => {
    const r = parseXaiBalance({ changes: [] }, 1, "management");
    expect(r.ok).toBe(false);
  });
});

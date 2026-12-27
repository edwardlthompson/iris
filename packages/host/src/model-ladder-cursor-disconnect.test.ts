import { describe, expect, it } from "vitest";
import { ladderInventory, type Quota } from "./model-ladder.js";

/**
 * With the Cursor leg disconnected, its rows must have no quota, the same way the Grok Build leg's rows do when that leg is
 * off. The Venice pool row for Grok 4.7 is a separate route: disconnecting a leg must leave it available.
 */
const BASE: Quota = {
  cursorLeft: 100,
  groups: {},
  claudeOn: false,
  antiOn: false,
  grokOn: false,
  poolOn: true,
  poolModels: ["venice/grok-4-7"],
};

describe("disconnected Cursor leg", () => {
  it("gives every Cursor-leg row no quota while the leg is disconnected", () => {
    const cursorRows = ladderInventory({ ...BASE, cursorOn: false }).filter(
      (r) => r.leg === "cursor",
    );
    expect(cursorRows.length).toBeGreaterThan(0);
    for (const row of cursorRows) expect(row.remainingPct).toBe(0);
  });

  it("keeps the Cursor-leg rows at their quota while the leg is connected", () => {
    const cursorRows = ladderInventory({ ...BASE, cursorOn: true }).filter(
      (r) => r.leg === "cursor",
    );
    expect(cursorRows.length).toBeGreaterThan(0);
    for (const row of cursorRows) expect(row.remainingPct).toBe(100);
  });

  it("keeps the Venice pool row for Grok 4.7 available while the Cursor leg is disconnected", () => {
    const rows = ladderInventory({ ...BASE, cursorOn: false });
    const pool = rows.find((r) => r.leg === "pool" && r.id.includes("grok-4-7"));
    expect(pool).toBeDefined();
    expect(pool?.remainingPct).toBeGreaterThan(0);
  });
});

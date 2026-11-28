import { describe, expect, it } from "vitest";
import { matchCursorProjectRow, slugRepo } from "./workspace-cdp.js";

describe("cursor workspace project matcher", () => {
  it("matches project rows across casing, spaces, and punctuation", () => {
    const rows = ["cursor-remote-lite", "Prisim Mail", "Iris", "trendalgo-bot"];
    expect(slugRepo("TrendAlgo-Bot")).toBe("trendalgobot");
    expect(matchCursorProjectRow(rows, "iris")).toBe(2);
    expect(matchCursorProjectRow(rows, "trendalgo-bot")).toBe(3);
    expect(matchCursorProjectRow(rows, "nonexistent-repo")).toBe(-1);
  });
});

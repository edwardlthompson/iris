import { describe, expect, it } from "vitest";
import { DEFAULT_SORT, nextSort, sortArrow, sortRows } from "../www/table-sort.js";

const rows = [
  { name: "beta", cost: 5, turns: 2 },
  { name: "alpha", cost: 1, turns: 10 },
  { name: "gamma", cost: 3, turns: 30 },
];
const columns = {
  name: { kind: "text", value: (r: { name: string }) => r.name },
  cost: { kind: "num", value: (r: { cost: number }) => r.cost },
  turns: { kind: "num", value: (r: { turns: number }) => r.turns },
};
const names = (list: { name: string }[]) => list.map((r) => r.name);

describe("sortRows", () => {
  it("sorts numbers largest first, then smallest first", () => {
    expect(names(sortRows(rows, { key: "cost", dir: "desc" }, columns))).toEqual([
      "beta",
      "gamma",
      "alpha",
    ]);
    expect(names(sortRows(rows, { key: "turns", dir: "asc" }, columns))).toEqual([
      "beta",
      "alpha",
      "gamma",
    ]);
  });

  it("sorts names A to Z, and Z to A", () => {
    expect(names(sortRows(rows, { key: "name", dir: "asc" }, columns))).toEqual([
      "alpha",
      "beta",
      "gamma",
    ]);
    expect(names(sortRows(rows, { key: "name", dir: "desc" }, columns))).toEqual([
      "gamma",
      "beta",
      "alpha",
    ]);
  });

  it("keeps the original order for equal values", () => {
    const tied = [
      { name: "first", cost: 2, turns: 1 },
      { name: "second", cost: 2, turns: 1 },
      { name: "third", cost: 9, turns: 1 },
    ];
    expect(names(sortRows(tied, { key: "cost", dir: "asc" }, columns))).toEqual([
      "first",
      "second",
      "third",
    ]);
    expect(names(sortRows(tied, { key: "cost", dir: "desc" }, columns))).toEqual([
      "third",
      "first",
      "second",
    ]);
  });

  it("puts a missing value last whichever way the table runs", () => {
    const gappy = [
      { name: "none", cost: null, turns: 1 },
      { name: "two", cost: 2, turns: 1 },
      { name: "nine", cost: 9, turns: 1 },
    ] as { name: string; cost: number | null; turns: number }[];
    const cols = {
      ...columns,
      cost: { kind: "num", value: (r: { cost: number | null }) => r.cost },
    };
    expect(names(sortRows(gappy, { key: "cost", dir: "desc" }, cols))).toEqual([
      "nine",
      "two",
      "none",
    ]);
    expect(names(sortRows(gappy, { key: "cost", dir: "asc" }, cols))).toEqual([
      "two",
      "nine",
      "none",
    ]);
  });

  it("returns the rows unchanged for a column it does not know, and never reorders the input", () => {
    const copy = [...rows];
    expect(names(sortRows(rows, { key: "nope", dir: "desc" }, columns))).toEqual(names(rows));
    sortRows(rows, { key: "cost", dir: "desc" }, columns);
    expect(rows).toEqual(copy);
  });
});

describe("nextSort", () => {
  it("starts a new text column A to Z, and a new number column largest first", () => {
    expect(nextSort(DEFAULT_SORT, "name", "text")).toEqual({ key: "name", dir: "asc" });
    expect(nextSort(DEFAULT_SORT, "turns", "num")).toEqual({ key: "turns", dir: "desc" });
  });

  it("reverses the direction when the same column is clicked again", () => {
    expect(nextSort({ key: "turns", dir: "desc" }, "turns", "num")).toEqual({
      key: "turns",
      dir: "asc",
    });
    expect(nextSort({ key: "turns", dir: "asc" }, "turns", "num")).toEqual({
      key: "turns",
      dir: "desc",
    });
  });

  it("starts with cost, largest first", () => {
    expect(DEFAULT_SORT).toEqual({ key: "cost", dir: "desc" });
  });
});

describe("sortArrow", () => {
  it("shows an arrow on the active column only, pointing the way it sorts", () => {
    expect(sortArrow({ key: "cost", dir: "desc" }, "cost")).toBe(" ▼");
    expect(sortArrow({ key: "cost", dir: "asc" }, "cost")).toBe(" ▲");
    expect(sortArrow({ key: "cost", dir: "desc" }, "turns")).toBe("");
    expect(sortArrow(null, "cost")).toBe("");
  });
});

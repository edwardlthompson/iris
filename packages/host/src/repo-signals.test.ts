import { describe, expect, it } from "vitest";
import { repoSignalsFrom } from "./repo-signals.js";

describe("repoSignalsFrom", () => {
  it("sums added and deleted lines and counts changed files", () => {
    const s = repoSignalsFrom([
      { name: "src/a.ts", add: "12", del: "3" },
      { name: "src/b.ts", add: "5", del: "0" },
    ]);
    expect(s).toEqual({ files: ["src/a.ts", "src/b.ts"], diffLines: 20, diffFileCount: 2 });
  });

  it("reads binary files (dash counts) as zero lines but still counts them as files", () => {
    const s = repoSignalsFrom([{ name: "logo.png", add: "-", del: "-" }]);
    expect(s).toEqual({ files: ["logo.png"], diffLines: 0, diffFileCount: 1 });
  });

  it("returns an empty signal for a clean working tree", () => {
    expect(repoSignalsFrom([])).toEqual({ files: [], diffLines: 0, diffFileCount: 0 });
  });
});

import { describe, expect, it } from "vitest";
import { repoLockLine } from "./workspace-lock.js";

describe("repoLockLine", () => {
  const lock = { path: "C:/work/Iris", name: "Iris", branch: "main" };

  it("names the one locked repo for edits", () => {
    expect(repoLockLine(lock)).toContain("edit only C:/work/Iris (Iris on branch main)");
  });

  it("allows reading other repos", () => {
    expect(repoLockLine(lock)).toContain("You may read other local and GitHub repositories");
  });

  it("does not forbid opening other repos", () => {
    expect(repoLockLine(lock)).not.toMatch(/do not open/i);
  });
});

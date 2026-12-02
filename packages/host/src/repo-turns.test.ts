import { describe, expect, it } from "vitest";
import { onRepoIdle, repoTurnBusy, repoTurnEnded, repoTurnStarted } from "./repo-turns.js";

describe("repo turns", () => {
  it("is busy from a start until every start has an end", () => {
    repoTurnStarted("C:/t1/app");
    repoTurnStarted("C:/t1/app");
    expect(repoTurnBusy("C:/t1/app")).toBe(true);
    repoTurnEnded("C:/t1/app");
    expect(repoTurnBusy("C:/t1/app")).toBe(true);
    repoTurnEnded("C:/t1/app");
    expect(repoTurnBusy("C:/t1/app")).toBe(false);
  });

  it("matches a repo path regardless of slashes and case", () => {
    repoTurnStarted("C:\\T2\\App");
    expect(repoTurnBusy("c:/t2/app")).toBe(true);
    repoTurnEnded("c:/t2/app");
    expect(repoTurnBusy("C:/T2/App")).toBe(false);
  });

  it("tells listeners when a repo goes idle, and only then", () => {
    const seen: string[] = [];
    const off = onRepoIdle((path) => seen.push(path));
    repoTurnStarted("C:/t3/app");
    repoTurnStarted("C:/t3/app");
    repoTurnEnded("C:/t3/app");
    expect(seen).toEqual([]);
    repoTurnEnded("C:/t3/app");
    expect(seen).toEqual(["C:/t3/app"]);
    off();
  });

  it("ignores an end with no start", () => {
    expect(() => repoTurnEnded("C:/t4/app")).not.toThrow();
    expect(repoTurnBusy("C:/t4/app")).toBe(false);
  });

  it("keeps one repo's turn apart from another repo", () => {
    repoTurnStarted("C:/t5/a");
    expect(repoTurnBusy("C:/t5/b")).toBe(false);
    repoTurnEnded("C:/t5/a");
  });
});

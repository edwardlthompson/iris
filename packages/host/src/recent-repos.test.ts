import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  readRecentRepos,
  recordRecentRepo,
  rememberRepo,
  RECENT_REPOS_MAX,
} from "./recent-repos.js";

describe("recordRecentRepo", () => {
  it("puts the newest repo first, and keeps no repo twice, ignoring case", () => {
    expect(recordRecentRepo(["C:/a", "C:/b"], "C:/b")).toEqual(["C:/b", "C:/a"]);
    expect(recordRecentRepo(["C:/A"], "c:/a")).toEqual(["c:/a"]);
  });

  it("keeps the ten newest", () => {
    const list = Array.from({ length: RECENT_REPOS_MAX }, (_, i) => `C:/r${i}`);
    const next = recordRecentRepo(list, "C:/new");
    expect(next).toHaveLength(RECENT_REPOS_MAX);
    expect(next[0]).toBe("C:/new");
    expect(next).not.toContain(`C:/r${RECENT_REPOS_MAX - 1}`);
  });
});

describe("rememberRepo and readRecentRepos", () => {
  it("writes the list to a file, reads it back, and reads nothing from a broken file", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-recent-"));
    try {
      const file = join(dir, "recent-repos.json");
      expect(readRecentRepos(file)).toEqual([]);
      rememberRepo(file, "C:/x/one");
      rememberRepo(file, "C:/x/two");
      expect(readRecentRepos(file)).toEqual(["C:/x/two", "C:/x/one"]);
      writeFileSync(file, "{not json");
      expect(readRecentRepos(file)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

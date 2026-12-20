import { describe, expect, it } from "vitest";
import {
  repoFavKey,
  repoMenuHtml,
  repoSwitcherHtml,
  toggleFavoriteRepo,
} from "../www/repo-switcher.js";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  };
}

describe("repo-switcher two-level menu and favorite stars", () => {
  const repos = [
    { name: "iris", path: "C:\\Users\\edwar\\Iris", cloned: true, branch: "main" },
    { name: "uncloned-tool", slug: "edwardlthompson/uncloned-tool", cloned: false },
  ];

  it("puts Repo Tools & Rules at the top level and Switch repository as a secondary menu trigger", () => {
    const html = repoMenuHtml(repos, "C:\\Users\\edwar\\Iris");
    expect(html).toContain('id="repoOpenListBtn"');
    expect(html).toContain("Switch repository");
    expect(html).toContain("Current Repo Tools &amp; Rules");
    expect(html).toContain('data-repo-act="code-intel"');
    expect(html).toContain('data-repo-act="tools"');
    expect(html).toContain('data-repo-act="rules"');
    expect(html).not.toContain("uncloned-tool");
  });

  it("renders favorite stars for both cloned and uncloned GitHub repos and persists toggles", () => {
    const storage = memoryStorage();
    const key = repoFavKey(repos[1]);
    expect(key).toBe("github:edwardlthompson/uncloned-tool");
    toggleFavoriteRepo(key, storage);
    const html = repoSwitcherHtml(repos, "C:\\Users\\edwar\\Iris", { storage, showBack: true });
    expect(html).toContain('id="repoBackBtn"');
    expect(html).toContain(`data-fav-repo="${key}"`);
    expect(html).toContain("★");
    // Starred uncloned repo sorts before unstarred cloned repo
    expect(html.indexOf("uncloned-tool")).toBeLessThan(html.indexOf(">iris<"));
  });
});

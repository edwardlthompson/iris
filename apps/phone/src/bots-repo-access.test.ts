import { describe, expect, it } from "vitest";
import {
  botRepoAccessFieldHtml,
  botSaveBundle,
  readRepoAccess,
  readSkillChoices,
  repoScopeForSave,
} from "../www/bots-tab-form.js";

const repos = ["Iris", "Argus", "Notes"];

describe("botRepoAccessFieldHtml", () => {
  it("renders nothing when no repos are cloned yet", () => {
    expect(botRepoAccessFieldHtml([], undefined)).toBe("");
  });

  it("offers Select all and Select none above one checkbox per repo", () => {
    const html = botRepoAccessFieldHtml(repos, undefined);
    expect(html).toContain('data-bt="repoAll"');
    expect(html).toContain('data-bt="repoNone"');
    expect(html).toContain("Select all");
    expect(html).toContain("Select none");
    expect(html.match(/data-bt-repo="/g)).toHaveLength(3);
  });

  it("ticks every repo when the bot has no saved list (it reaches all of them)", () => {
    const html = botRepoAccessFieldHtml(repos, undefined);
    expect(html.match(/data-bt-repo="[^"]*" checked/g)).toHaveLength(3);
  });

  it("ticks only the repos the bot is saved to reach", () => {
    const html = botRepoAccessFieldHtml(repos, ["Argus"]);
    expect(html).toMatch(/data-bt-repo="Argus" checked/);
    expect(html).not.toMatch(/data-bt-repo="Iris" checked/);
    expect(html).not.toMatch(/data-bt-repo="Notes" checked/);
  });

  it("ticks nothing when the saved list is empty (the bot reaches no repo)", () => {
    const html = botRepoAccessFieldHtml(repos, []);
    expect(html).not.toMatch(/data-bt-repo="[^"]*" checked/);
  });

  it("escapes repo names so they cannot break the markup", () => {
    const html = botRepoAccessFieldHtml(['<img src=x onerror="1">'], undefined);
    expect(html).not.toContain("<img");
  });
});

/** A minimal form root: the repo grid is on screen when `grid` is true; `ticked` names the boxes that are checked. */
function fakeForm({ grid, names, ticked }: { grid: boolean; names: string[]; ticked: string[] }) {
  const boxes = names.map((name) => ({
    checked: ticked.includes(name),
    getAttribute: (attr: string) => (attr === "data-bt-repo" ? name : null),
  }));
  return {
    querySelector: (sel: string) => (sel === "#btRepoAccessField" && grid ? {} : null),
    querySelectorAll: () => boxes,
  };
}

describe("readRepoAccess", () => {
  it("returns null when every repo is ticked, which saves as every repo", () => {
    expect(
      readRepoAccess(fakeForm({ grid: true, names: repos, ticked: repos }), ["Iris"]),
    ).toBeNull();
  });

  it("returns the ticked repos when only some are ticked", () => {
    expect(
      readRepoAccess(fakeForm({ grid: true, names: repos, ticked: ["Iris", "Argus"] })),
    ).toEqual(["Iris", "Argus"]);
  });

  it("returns an empty list when nothing is ticked (a real choice: no repo)", () => {
    expect(readRepoAccess(fakeForm({ grid: true, names: repos, ticked: [] }))).toEqual([]);
  });

  it("keeps a saved repo that has no box on screen, so a save does not drop it", () => {
    const root = fakeForm({ grid: true, names: ["Iris"], ticked: ["Iris"] });
    expect(readRepoAccess(root, ["Iris", "Gone Repo"])).toEqual(["Iris", "Gone Repo"]);
  });

  it("returns undefined when no repo grid is on screen, so a save keeps the saved list", () => {
    expect(
      readRepoAccess(fakeForm({ grid: false, names: repos, ticked: [] }), ["Iris"]),
    ).toBeUndefined();
  });
});

describe("readSkillChoices keeps skills the form cannot show", () => {
  const skillRoot = (ticked: string[]) => ({
    querySelector: (sel: string) => (sel === "#btSkillsField" ? {} : null),
    querySelectorAll: (sel: string) => {
      const chips = ["repo-map", "csv-export"].map((name) => ({
        checked: ticked.includes(name),
        getAttribute: () => name,
      }));
      return sel === "[data-bt-skill]:checked" ? chips.filter((c) => c.checked) : chips;
    },
  });

  it("keeps a saved skill that has no chip on screen (it lives in another repo)", () => {
    const got = readSkillChoices(skillRoot(["csv-export"]), ["csv-export", "adr", "best-of-n"]);
    expect(got).toEqual(["csv-export", "adr", "best-of-n"]);
  });

  it("still drops a shown skill the user unticked", () => {
    const got = readSkillChoices(skillRoot([]), ["repo-map", "adr"]);
    expect(got).toEqual(["adr"]);
  });
});

describe("botSaveBundle carries the repo list", () => {
  it("passes the repo access list in the saved bot", () => {
    const bundle = botSaveBundle({
      id: "b1",
      form: { name: "N", systemPrompt: "S", mode: "chat", repoAccess: ["Argus"] },
      sched: null,
      cron: "",
      taskPrompt: "",
      notifyOn: "always",
    });
    expect(bundle.bot.repoAccess).toEqual(["Argus"]);
  });
});

describe("repoScopeForSave", () => {
  it("saves a Repo Agent with every repo ticked and none pinned as all", () => {
    expect(repoScopeForSave({ mode: "repo", repoName: "", repoAccess: null })).toBe("all");
  });

  it("keeps a Repo Agent locked when a repo is pinned on the phone", () => {
    expect(repoScopeForSave({ mode: "repo", repoName: "Lineage Lens", repoAccess: null })).toBe(
      "locked",
    );
  });

  it("keeps a Repo Agent locked when some repos are unticked", () => {
    expect(repoScopeForSave({ mode: "repo", repoName: "", repoAccess: ["Iris"] })).toBe("locked");
  });

  it("saves a chat bot as locked, as before", () => {
    expect(repoScopeForSave({ mode: "chat", repoName: "", repoAccess: null })).toBe("locked");
  });
});

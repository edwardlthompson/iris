import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { repoAccessFor, listBots, saveBot, type IrisBot } from "./bots-schedules.js";
import {
  editOtherReposAllowed,
  filterRepoAccess,
  repoAccessAllows,
  runWithEditOtherRepos,
  runWithRepoAccess,
} from "./repo-access.js";

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-repo-access-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

const prev = (repoAccess?: string[]): IrisBot =>
  ({
    id: "p",
    name: "P",
    systemPrompt: "S",
    mode: "chat",
    webSearch: true,
    createdAt: 1,
    repoAccess,
  }) as IrisBot;

describe("repoAccessFor", () => {
  it("keeps the saved list when the save sends none", () => {
    expect(repoAccessFor({}, prev(["Argus"]))).toEqual(["Argus"]);
  });

  it("clears the list to every repo when the save sends null", () => {
    expect(repoAccessFor({ repoAccess: null }, prev(["Argus"]))).toBeUndefined();
  });

  it("stores exactly the names sent, empty included (an empty list reaches no repo)", () => {
    expect(repoAccessFor({ repoAccess: ["Iris", "Argus"] }, undefined)).toEqual(["Iris", "Argus"]);
    expect(repoAccessFor({ repoAccess: [] }, prev(["Argus"]))).toEqual([]);
  });

  it("drops non-string and repeated names, and keeps the saved list for a bad shape", () => {
    expect(repoAccessFor({ repoAccess: ["Iris", 7, "Iris", "  "] }, undefined)).toEqual(["Iris"]);
    expect(repoAccessFor({ repoAccess: "Iris" }, prev(["Argus"]))).toEqual(["Argus"]);
  });
});

describe("saveBot persists the repo list", () => {
  it("saves a narrowed list, then clears it with null", () => {
    const bot = saveBot({
      name: "Chat",
      systemPrompt: "Help.",
      mode: "chat",
      repoAccess: ["Argus"],
    });
    expect(listBots().find((b) => b.id === bot.id)?.repoAccess).toEqual(["Argus"]);
    saveBot({ id: bot.id, name: "Chat", systemPrompt: "Help.", mode: "chat", repoAccess: null });
    expect(listBots().find((b) => b.id === bot.id)?.repoAccess).toBeUndefined();
  });

  it("keeps the saved list when a later save leaves the field out", () => {
    const bot = saveBot({
      name: "Chat",
      systemPrompt: "Help.",
      mode: "chat",
      repoAccess: ["Argus"],
    });
    saveBot({ id: bot.id, name: "Chat renamed", systemPrompt: "Help.", mode: "chat" });
    expect(listBots().find((b) => b.id === bot.id)?.repoAccess).toEqual(["Argus"]);
  });
});

describe("runWithRepoAccess", () => {
  it("allows every repo outside a bot turn", () => {
    expect(repoAccessAllows("Anything")).toBe(true);
  });

  it("allows every repo when the bot has no list", async () => {
    await runWithRepoAccess(undefined, async () => {
      expect(repoAccessAllows("Iris")).toBe(true);
    });
  });

  it("allows only the listed repos, matched without regard to case", async () => {
    await runWithRepoAccess(["Argus"], async () => {
      expect(repoAccessAllows("argus")).toBe(true);
      expect(repoAccessAllows("Iris")).toBe(false);
    });
  });

  it("allows nothing for an empty list", async () => {
    await runWithRepoAccess([], async () => {
      expect(repoAccessAllows("Iris")).toBe(false);
    });
  });

  it("reaches the awaited work inside the turn, and ends with the turn", async () => {
    await runWithRepoAccess(["Argus"], async () => {
      await new Promise((r) => setTimeout(r, 1));
      expect(repoAccessAllows("Iris")).toBe(false);
    });
    expect(repoAccessAllows("Iris")).toBe(true);
  });

  it("filters rows to the bot's list", async () => {
    const rows = [{ name: "Iris" }, { name: "Argus" }];
    await runWithRepoAccess(["Iris"], async () => {
      expect(filterRepoAccess(rows)).toEqual([{ name: "Iris" }]);
    });
    expect(filterRepoAccess(rows)).toEqual(rows);
  });
});

describe("runWithEditOtherRepos", () => {
  it("is off outside a bot turn", () => {
    expect(editOtherReposAllowed()).toBe(false);
  });

  it("is on only inside a turn that allows it", async () => {
    await runWithEditOtherRepos(true, async () => {
      expect(editOtherReposAllowed()).toBe(true);
    });
    await runWithEditOtherRepos(false, async () => {
      expect(editOtherReposAllowed()).toBe(false);
    });
    expect(editOtherReposAllowed()).toBe(false);
  });

  it("reaches the awaited work inside the turn, and ends with the turn", async () => {
    await runWithEditOtherRepos(true, async () => {
      await new Promise((r) => setTimeout(r, 1));
      expect(editOtherReposAllowed()).toBe(true);
    });
    expect(editOtherReposAllowed()).toBe(false);
  });

  it("leaves the repo list in force: a repo the list leaves out stays unreachable while editing is on", async () => {
    await runWithRepoAccess(["Argus"], () =>
      runWithEditOtherRepos(true, async () => {
        expect(repoAccessAllows("Iris")).toBe(false);
        expect(editOtherReposAllowed()).toBe(true);
      }),
    );
  });
});

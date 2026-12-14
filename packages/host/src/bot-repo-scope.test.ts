import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { READ_ONLY_OMIT, parseBotProfile } from "./bot-profiles.js";
import {
  ALL_REPOS_EDIT_OTHER_NOTE,
  ALL_REPOS_EDIT_OTHER_TURBO_NOTE,
  ALL_REPOS_NOTE,
  botMayEditOtherRepos,
  botNeedsLockedRepo,
  botPrompt,
  botReadsEveryRepo,
  botRunsFree,
  repoRootFor,
} from "./bot-run-types.js";
import { listBots, saveBot, type IrisBot } from "./bots-schedules.js";

/**
 * Argus must read every local repo without a repo picked in Iris, and a bot's profile and repo scope must survive a save.
 */
let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-bot-scope-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("bot repo scope and profile persist through saveBot", () => {
  it("stores an all-repos scope and a profile, and reads them back", () => {
    const bot = saveBot({
      name: "Argus Report",
      systemPrompt: "Report.",
      mode: "repo",
      repoScope: "all",
      profile: "repo_watcher",
    });
    const stored = listBots().find((b) => b.id === bot.id);
    expect(stored?.repoScope).toBe("all");
    expect(stored?.profile).toBe("repo_watcher");
  });

  it("keeps the saved scope and profile when a later save sends neither", () => {
    const first = saveBot({
      name: "Argus",
      systemPrompt: "R.",
      mode: "repo",
      repoScope: "all",
      profile: "full",
    });
    const again = saveBot({
      id: first.id,
      name: "Argus",
      systemPrompt: "R, updated.",
      mode: "repo",
    });
    expect(again.repoScope).toBe("all");
    expect(again.profile).toBe("full");
  });

  it("ignores an unknown scope or profile and keeps the saved one", () => {
    const first = saveBot({
      name: "Argus",
      systemPrompt: "R.",
      mode: "repo",
      repoScope: "all",
      profile: "analyst",
    });
    const again = saveBot({
      id: first.id,
      name: "Argus",
      systemPrompt: "R.",
      mode: "repo",
      repoScope: "everything" as unknown as "all",
      profile: "root" as unknown as "full",
    });
    expect(again.repoScope).toBe("all");
    expect(again.profile).toBe("analyst");
  });

  it("pins a repo bot to the repo picked on the phone, and clears the pin on an empty name", () => {
    const first = saveBot({
      name: "Lineage",
      systemPrompt: "R.",
      mode: "repo",
      repoScope: "locked",
      repoName: "  Lineage Lens  ",
    });
    expect(listBots().find((b) => b.id === first.id)?.repoName).toBe("Lineage Lens");
    const kept = saveBot({ id: first.id, name: "Lineage", systemPrompt: "R.", mode: "repo" });
    expect(kept.repoName).toBe("Lineage Lens");
    const cleared = saveBot({
      id: first.id,
      name: "Lineage",
      systemPrompt: "R.",
      mode: "repo",
      repoName: "",
    });
    expect(cleared.repoName).toBeUndefined();
  });

  it("gives a repo bot a saved scope even when the save sends none", () => {
    const bot = saveBot({ name: "Argus", systemPrompt: "R.", mode: "repo" });
    expect(bot.repoScope).toBe("locked");
    const chat = saveBot({ name: "Helper", systemPrompt: "H." });
    expect(chat.repoScope).toBeUndefined();
  });

  it("keeps a saved repo bot's mode when a save sends none", () => {
    const first = saveBot({ name: "Argus", systemPrompt: "R.", mode: "repo", repoScope: "all" });
    const again = saveBot({ id: first.id, name: "Argus", systemPrompt: "R, updated." });
    expect(again.mode).toBe("repo");
    expect(again.repoScope).toBe("all");
  });

  it("parses only the known profiles", () => {
    expect(parseBotProfile("repo_watcher")).toBe("repo_watcher");
    expect(parseBotProfile("root")).toBeUndefined();
    expect(parseBotProfile(undefined)).toBeUndefined();
  });
});

describe("which bots are locked to one repo", () => {
  const codebot = (over: Partial<IrisBot>) =>
    ({ mode: "repo" as const, ...over }) as Pick<IrisBot, "mode" | "repoName">;

  it("a codebot needs the repo chosen in Iris, and does not run free", () => {
    expect(botNeedsLockedRepo(codebot({}))).toBe(true);
    expect(botRunsFree(codebot({}))).toBe(false);
  });

  it("a codebot pinned to a repo on the phone needs no repo chosen in Iris", () => {
    expect(botNeedsLockedRepo(codebot({ repoName: "Lineage Lens" }))).toBe(false);
  });

  it("a Repo Agent saved to every repo runs free: it needs no repo and reaches every repo", () => {
    const everyRepo = codebot({ repoScope: "all" } as Partial<IrisBot>);
    expect(botNeedsLockedRepo(everyRepo)).toBe(false);
    expect(botRunsFree(everyRepo)).toBe(true);
  });

  it("a Repo Agent locked to the repo chosen in Iris stays locked when its scope is locked", () => {
    const locked = codebot({ repoScope: "locked" } as Partial<IrisBot>);
    expect(botNeedsLockedRepo(locked)).toBe(true);
    expect(botRunsFree(locked)).toBe(false);
  });

  it("a Repo Agent pinned to a repo stays on that repo even with the all-repos scope", () => {
    const pinned = codebot({ repoScope: "all", repoName: "Lineage Lens" } as Partial<IrisBot>);
    expect(botReadsEveryRepo(pinned)).toBe(false);
    expect(botRunsFree(pinned)).toBe(false);
  });

  it("a scheduled codebot is free: it needs no repo and reaches every repo", () => {
    expect(botNeedsLockedRepo(codebot({}), true)).toBe(false);
    expect(botRunsFree(codebot({}), true)).toBe(true);
  });

  it("a chat bot is free: it needs no repo and reaches every repo", () => {
    expect(botNeedsLockedRepo({ mode: "chat" })).toBe(false);
    expect(botRunsFree({ mode: "chat" })).toBe(true);
  });
});

describe("the prompt tells an all-repos bot how to read", () => {
  const base = {
    id: "a1",
    name: "Argus",
    systemPrompt: "Report.",
    webSearch: true,
    createdAt: 0,
  } as IrisBot;

  it("adds the approval note with the list_repos step for a chat bot", () => {
    const text = botPrompt({ ...base, mode: "chat" }, "Report on my repos");
    expect(text).toContain(ALL_REPOS_NOTE);
    expect(text).toContain("list_repos");
  });

  it("lists the repos and their paths in place of the list_repos step when the catalog is known", () => {
    const repos = [
      { name: "Iris", path: "C:/Users/edwar/Iris", branch: "main" },
      { name: "argus-runner", path: "C:/Users/edwar/Argus Runner/argus-runner", branch: null },
    ];
    const text = botPrompt({ ...base, mode: "chat" }, "Report on my repos", undefined, repos);
    expect(text).toContain("C:/Users/edwar/Iris");
    expect(text).toContain("C:/Users/edwar/Argus Runner/argus-runner");
    expect(text).toContain("Iris (main)");
    expect(text).not.toContain("list_repos");
  });

  it("gives a locked codebot the read-only note too: it reads every repo but edits only its own", () => {
    const text = botPrompt({ ...base, mode: "repo" }, "Report on my repo");
    expect(text).toContain(ALL_REPOS_NOTE);
    expect(text).toContain("Only the locked repo can be edited");
  });

  it("adds the note to a scheduled codebot, which runs free", () => {
    const text = botPrompt({ ...base, mode: "repo" }, "Report on my repos", undefined, []);
    expect(text).toContain(ALL_REPOS_NOTE);
  });
});

describe("the folder a CLI leg runs in covers every repo the bot reads", () => {
  it("is the deepest folder all the repos share", () => {
    expect(repoRootFor(["C:/Users/edwar/Iris", "C:/Users/edwar/Argus Runner/argus-runner"])).toBe(
      "C:/Users/edwar",
    );
  });

  it("accepts Windows separators and a trailing slash", () => {
    expect(repoRootFor(["C:\\Users\\edwar\\Iris\\", "C:\\Users\\edwar\\Iris"])).toBe(
      "C:/Users/edwar/Iris",
    );
  });

  it("keeps a drive root with its slash", () => {
    expect(repoRootFor(["C:/a/x", "C:/b/y"])).toBe("C:/");
  });

  it("returns null when there are no repos or nothing is shared", () => {
    expect(repoRootFor([])).toBeNull();
    expect(repoRootFor(["C:/a", "D:/b"])).toBeNull();
  });
});

describe("a read-only run has no write tool", () => {
  it("omits every tool that changes files, runs a command or acts outside Iris", () => {
    for (const name of [
      "edit_file",
      "write_file",
      "delete_file",
      "propose_patch",
      "shell_session",
      "mcp_call",
    ]) {
      expect(READ_ONLY_OMIT).toContain(name);
    }
  });

  it("keeps the tools that read the repos", () => {
    for (const name of ["list_repos", "read_file", "list_files", "grep_search", "git_diff"]) {
      expect(READ_ONLY_OMIT).not.toContain(name);
    }
  });
});

describe("a Repo Agent may edit other repos only when its setting is on", () => {
  const coder = { name: "Coder", systemPrompt: "Fix.", mode: "repo" as const };

  it("is off for a new bot, and a chat bot never edits", () => {
    const bot = saveBot(coder);
    expect(bot.editOtherRepos).toBe(false);
    expect(botMayEditOtherRepos(bot)).toBe(false);
    expect(botMayEditOtherRepos({ mode: "chat", editOtherRepos: true })).toBe(false);
  });

  it("stores the owner's choice, keeps it when a save leaves it out, and turns it off", () => {
    const first = saveBot({ ...coder, editOtherRepos: true });
    expect(listBots().find((b) => b.id === first.id)?.editOtherRepos).toBe(true);
    const kept = saveBot({ id: first.id, ...coder });
    expect(botMayEditOtherRepos(kept)).toBe(true);
    const off = saveBot({ id: first.id, ...coder, editOtherRepos: false });
    expect(botMayEditOtherRepos(off)).toBe(false);
  });

  it("ignores a value that is not a boolean and keeps the saved one", () => {
    const first = saveBot({ ...coder, editOtherRepos: true });
    const again = saveBot({
      id: first.id,
      ...coder,
      editOtherRepos: "no" as unknown as boolean,
    });
    expect(botMayEditOtherRepos(again)).toBe(true);
  });

  it("tells the bot it may edit another repo by naming it, and keeps the lock otherwise", () => {
    const base = { ...coder, id: "c1", webSearch: true, createdAt: 0 } as IrisBot;
    const on = botPrompt({ ...base, editOtherRepos: true }, "Fix Argus");
    expect(on).toContain(ALL_REPOS_EDIT_OTHER_NOTE);
    expect(on).toContain("pass its name as the repo argument");
    expect(on).not.toContain("Only the locked repo can be edited");
    const off = botPrompt(base, "Fix Argus");
    expect(off).toContain(ALL_REPOS_NOTE);
    expect(off).not.toContain("pass its name as the repo argument");
  });

  it("gives a Repo Agent in Turbo the turbo edit-other note", () => {
    const base = { ...coder, id: "c2", webSearch: true, createdAt: 0 } as IrisBot;
    const text = botPrompt({ ...base, editOtherRepos: true }, "Fix it", undefined, [], true);
    expect(text).toContain(ALL_REPOS_EDIT_OTHER_TURBO_NOTE);
  });

  it("lists the repos with the edit-other wording when the bot has a list", () => {
    const base = { ...coder, id: "c3", webSearch: true, createdAt: 0 } as IrisBot;
    const repos = [{ name: "Argus", path: "C:/repos/Argus", branch: "main" }];
    const text = botPrompt({ ...base, editOtherRepos: true }, "Fix it", undefined, repos);
    expect(text).toContain("C:/repos/Argus");
    expect(text).toContain("pass its name as the repo argument");
    expect(text).not.toContain("Only the locked repo can be edited");
  });
});

describe("botPrompt for a free bot", () => {
  const bot = { name: "Helper", systemPrompt: "Run.", mode: "chat" } as IrisBot;

  it("says edits wait for approval when the bot is not writable", () => {
    expect(botPrompt(bot, "go")).toContain("Edits and commands wait for the owner's approval");
  });

  it("says edits run without asking when the bot may write", () => {
    const prompt = botPrompt(bot, "go", undefined, [], true);
    expect(prompt).toContain("You are in Turbo here");
    expect(prompt).not.toContain("wait for the owner's approval");
  });
});

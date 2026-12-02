import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  expandCommand,
  needsApproval,
  commandDescription,
  commandList,
  parseSlashCall,
  slashPrompt,
  stripFrontMatter,
} from "./slash-commands.js";
import { repoCommandFiles, resolveSlashPrompt } from "./slash-prompt.js";

const FILE = '---\ndescription: "Say hi"\n---\n# Greet\n\nSay hello to $ARGUMENTS, then stop.\n';
const PLAIN = "# Status\n\nPrint the report.\n";

describe("slash commands: parsing and expansion", () => {
  it("reads the command name and the user's words", () => {
    expect(parseSlashCall("/ship now please")).toEqual({ name: "ship", args: "now please" });
    expect(parseSlashCall("/status")).toEqual({ name: "status", args: "" });
    expect(parseSlashCall("  /adr\nDecide the cache")).toEqual({
      name: "adr",
      args: "Decide the cache",
    });
  });

  it("leaves a prompt alone when it does not start with a command name", () => {
    expect(parseSlashCall("fix the /usr/bin path")).toBeNull();
    expect(parseSlashCall("/ not a command")).toBeNull();
    expect(parseSlashCall("//comment")).toBeNull();
  });

  it("drops the front matter and puts the user's words where $ARGUMENTS is", () => {
    expect(expandCommand(FILE, "Ada")).toBe("# Greet\n\nSay hello to Ada, then stop.");
  });

  it("adds the user's words after a command that has no placeholder", () => {
    expect(expandCommand(PLAIN, "focus on the tests")).toBe(
      "# Status\n\nPrint the report.\n\nExtra instructions from the user: focus on the tests",
    );
  });

  it("strips front matter only at the top of a file", () => {
    expect(stripFrontMatter("# A\n---\nnot front matter\n---\n")).toBe(
      "# A\n---\nnot front matter\n---\n",
    );
  });

  it("expands only the names the repo has", () => {
    const commands = new Map([["greet", FILE]]);
    expect(slashPrompt("/greet Ada", commands)?.text).toBe(
      "# Greet\n\nSay hello to Ada, then stop.",
    );
    expect(slashPrompt("/nope", commands)).toBeNull();
  });
});

describe("slash commands: which ones wait for the phone", () => {
  it("holds the commands that write files outside the reply, push, or send code to a second tool", () => {
    for (const name of [
      "ship",
      "push",
      "prerelease",
      "upgrade",
      "cleanup",
      "restore",
      "compact",
      "resume",
      "best-of-n",
      "codex-review",
    ]) {
      expect(needsApproval({ name, args: "" }), name).toBe(true);
    }
  });

  it("lets read-only and ordinary commands run at once", () => {
    expect(needsApproval({ name: "status", args: "" })).toBe(false);
    expect(needsApproval({ name: "adr", args: "Use Postgres" })).toBe(false);
  });

  it("holds update-deps only when it is asked to apply its updates", () => {
    expect(needsApproval({ name: "update-deps", args: "" })).toBe(false);
    expect(needsApproval({ name: "update-deps", args: "--apply" })).toBe(true);
    expect(needsApproval({ name: "update-deps", args: "scan --apply-later" })).toBe(false);
  });
});

describe("slash commands: the repo's files and the phone's answer", () => {
  it("reads the command files from the repo's .claude/commands folder only", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-commands-"));
    try {
      mkdirSync(join(dir, ".claude", "commands"), { recursive: true });
      writeFileSync(join(dir, ".claude", "commands", "greet.md"), FILE);
      writeFileSync(join(dir, ".claude", "commands", "notes.txt"), "ignored");
      expect([...repoCommandFiles(dir).keys()]).toEqual(["greet"]);
      expect(repoCommandFiles(join(dir, "missing")).size).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs a plain command at once, without asking the phone", async () => {
    const asked: string[] = [];
    const out = await resolveSlashPrompt(
      "/greet Ada",
      () => new Map([["greet", FILE]]),
      async (call) => {
        asked.push(call.name);
        return true;
      },
    );
    expect(out).toEqual({
      kind: "run",
      name: "greet",
      text: "# Greet\n\nSay hello to Ada, then stop.",
    });
    expect(asked).toEqual([]);
  });

  it("declines a command that needs approval when the phone does not allow it", async () => {
    const out = await resolveSlashPrompt(
      "/ship now",
      () => new Map([["ship", FILE]]),
      async () => false,
    );
    expect(out).toEqual({ kind: "declined", name: "ship" });
  });

  it("runs a command that needs approval once the phone allows it", async () => {
    const out = await resolveSlashPrompt(
      "/ship now",
      () => new Map([["ship", FILE]]),
      async () => true,
    );
    expect(out).toMatchObject({ kind: "run", name: "ship" });
  });

  it("does not read the command files for a prompt with no command name", async () => {
    let loaded = false;
    const out = await resolveSlashPrompt(
      "explain this",
      () => {
        loaded = true;
        return new Map();
      },
      async () => false,
    );
    expect(out).toEqual({ kind: "plain" });
    expect(loaded).toBe(false);
  });
});

describe("slash commands: the repo's own command files", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));

  it("expands every command the repo has, with no placeholder or front matter left", () => {
    const files = repoCommandFiles(root);
    expect(files.size).toBeGreaterThan(50);
    for (const name of files.keys()) {
      const text = slashPrompt(`/${name}`, files)?.text ?? "";
      expect(text, name).not.toMatch(/\$ARGUMENTS/);
      expect(text.startsWith("---"), name).toBe(false);
      expect(text.length, name).toBeGreaterThan(0);
    }
  });
});

describe("the /ship gate, by dry run (Sprint 31, row 49)", () => {
  const SHIP = "# Ship\n\nPush the branch when the checks pass.";

  it("asks the phone before any text is expanded, and names the push", async () => {
    const asked: string[] = [];
    await resolveSlashPrompt(
      "/ship now",
      () => new Map([["ship", SHIP]]),
      async (call) => {
        asked.push(`${call.name}:${call.args}`);
        return false;
      },
    );
    expect(asked).toEqual(["ship:now"]);
  });

  it("sends nothing to a leg when the phone does not allow it: no text is returned", async () => {
    const out = await resolveSlashPrompt(
      "/ship now",
      () => new Map([["ship", SHIP]]),
      async () => false,
    );
    expect(out).toEqual({ kind: "declined", name: "ship" });
    expect(out).not.toHaveProperty("text");
  });

  it("gives the expanded text only after the phone allows it", async () => {
    const out = await resolveSlashPrompt(
      "/ship now",
      () => new Map([["ship", SHIP]]),
      async () => true,
    );
    expect(out).toEqual({
      kind: "run",
      name: "ship",
      text: "# Ship\n\nPush the branch when the checks pass.\n\nExtra instructions from the user: now",
    });
  });
});

describe("the command list the phone shows (Sprint 38, row 79)", () => {
  it("reads the description from the front matter, quoted or not", () => {
    expect(commandDescription('---\ndescription: "Verify before merge"\n---\n# Verify')).toBe(
      "Verify before merge",
    );
    expect(commandDescription("---\ndescription: Save a checkpoint\n---\n# Compact")).toBe(
      "Save a checkpoint",
    );
  });

  it("gives an empty description when the file has no front matter", () => {
    expect(commandDescription("# Just a heading\n")).toBe("");
  });

  it("lists every command by name, with its description, in name order", () => {
    const list = commandList(
      new Map([
        ["verify", '---\ndescription: "Verify before merge"\n---\n# V'],
        ["adr", "# ADR\n"],
      ]),
    );
    expect(list).toEqual([
      { name: "adr", description: "" },
      { name: "verify", description: "Verify before merge" },
    ]);
  });
});

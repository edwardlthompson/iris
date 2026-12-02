import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { glossaryHtml } from "../www/glossary-sheet.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** The command list the host sends: each file in the repo's .claude/commands, with its front-matter description. */
function hostList(): { name: string; description: string }[] {
  const dir = join(repo, ".claude", "commands");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const text = readFileSync(join(dir, f), "utf8");
      const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
      const description = (/^description:\s*(.*)$/m.exec(front)?.[1] ?? "")
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2");
      return { name: f.slice(0, -3), description };
    });
}

describe("the command glossary (Sprint 38, row 80)", () => {
  it("lists every file in .cursor/commands, with a meaning", () => {
    const html = glossaryHtml(hostList());
    const cursorCommands = readdirSync(join(repo, ".cursor", "commands"))
      .filter((f) => f.endsWith(".md"))
      .map((f) => f.slice(0, -3));
    expect(cursorCommands.length).toBeGreaterThan(0);
    for (const name of cursorCommands) {
      expect(html, name).toContain(`<b>/${name}</b>`);
    }
  });

  it("gives every line a meaning, even when the file has no description", () => {
    const html = glossaryHtml([{ name: "adr", description: "" }]);
    expect(html).toContain("No description in this command&#39;s file.");
  });

  it("says so when the repo has no commands", () => {
    expect(glossaryHtml([])).toContain("No commands in this repo.");
  });

  it("is reached from a Glossary row in Settings", () => {
    const settings = readFileSync(join(repo, "apps", "phone", "www", "settings-sheet.js"), "utf8");
    expect(settings).toContain('row("glossary", "Glossary")');
    expect(settings).toContain("glossary: () => onGlossary?.()");
  });
});

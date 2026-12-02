#!/usr/bin/env node
/**
 * Checks that the Claude Code commands and the Cursor commands stay in step (Sprint 28, row 31).
 * `.cursor/commands` is the source. Every command needs a counterpart in the other folder, unless it is listed
 * as that tool's own. Every Claude command needs front matter that names a description. Every scripts/ path a
 * command names must exist in the repo.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Commands that exist only in Claude Code. */
export const CLAUDE_ONLY = new Set([
  "save-state",
  "resume-cloud",
  "init-project",
  "repo-status",
  "plan-row",
]);

/** Commands that exist only in Cursor. None today. */
export const CURSOR_ONLY = new Set();

/** True when the text opens with YAML front matter that names a description. */
export function hasFrontMatterDescription(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  return Boolean(match && /^description:\s*\S/m.test(match[1]));
}

/** The scripts/ paths a command names. A path under another folder, such as packages/scripts/x, is not one. */
export function scriptPaths(text) {
  const found = new Set();
  for (const match of text.matchAll(/(?<![\w./-])scripts\/[\w./-]*[\w/-]/g)) found.add(match[0]);
  return [...found];
}

/** The problems between the two command folders, one line each: the command's name, then what is wrong. */
export function parityProblems({ cursor, claude, pathExists }) {
  const problems = [];
  for (const name of [...cursor.keys()].sort()) {
    if (!claude.has(name) && !CURSOR_ONLY.has(name)) {
      problems.push(`${name}: missing in .claude/commands`);
    }
  }
  for (const name of [...claude.keys()].sort()) {
    if (!cursor.has(name) && !CLAUDE_ONLY.has(name)) {
      problems.push(`${name}: missing in .cursor/commands`);
    }
    if (!hasFrontMatterDescription(claude.get(name))) {
      problems.push(`${name}: .claude/commands needs front matter with a description`);
    }
  }
  for (const files of [cursor, claude]) {
    for (const name of [...files.keys()].sort()) {
      for (const path of scriptPaths(files.get(name))) {
        if (!pathExists(path)) problems.push(`${name}: names ${path}, which does not exist`);
      }
    }
  }
  return problems;
}

function readCommands(dir) {
  const files = new Map();
  if (!existsSync(dir)) return files;
  for (const file of readdirSync(dir)) {
    if (file.endsWith(".md")) files.set(file.slice(0, -3), readFileSync(join(dir, file), "utf8"));
  }
  return files;
}

/** The check for a repo: the test and the command line both run it. */
export function repoParity(root = ROOT) {
  return parityProblems({
    cursor: readCommands(join(root, ".cursor", "commands")),
    claude: readCommands(join(root, ".claude", "commands")),
    pathExists: (path) => existsSync(join(root, path)),
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const problems = repoParity();
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
  } else {
    console.log("Command parity: the Claude and Cursor command sets agree.");
  }
}

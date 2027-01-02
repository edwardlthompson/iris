#!/usr/bin/env node
// Device-serial guard: blocks a commit whose staged files contain a device serial from a local denylist.
//
// The denylist is a text file outside the repository: ~/.iris-device-serials.txt by default, or the path in the
// IRIS_DEVICE_SERIALS variable. The serials it names therefore never appear in a tracked file. The check reads each
// staged blob, not the working copy, so an unstaged edit cannot block a commit and a staged serial always does. It
// matches without regard to case, and it checks file names too. The message names files only, and it withholds any
// name that contains a listed serial. Entries shorter than six characters are ignored, so one stray short word cannot
// block every commit. With no denylist the check is skipped with a notice.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const MIN_LENGTH = 6;

function readPatterns(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line.length >= MIN_LENGTH && !line.startsWith("#"));
}

function git(args) {
  const result = spawnSync("git", args, { maxBuffer: 512 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(`git ${args[0]} failed: ${String(result.stderr).trim()}`);
  }
  return result.stdout;
}

function run() {
  const listPath = process.env.IRIS_DEVICE_SERIALS || join(homedir(), ".iris-device-serials.txt");
  if (!existsSync(listPath)) {
    console.log(`device-serial guard: no denylist at ${listPath}, so the check is skipped.`);
    return 0;
  }
  const patterns = readPatterns(readFileSync(listPath, "utf8"));
  if (patterns.length === 0) return 0;

  const staged = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])
    .toString("utf8")
    .split("\0")
    .filter(Boolean);

  const hits = [];
  for (const name of staged) {
    const lowered = name.toLowerCase();
    const nameHit = patterns.some((pattern) => lowered.includes(pattern));
    const text = git(["show", `:${name}`]).toString("utf8").toLowerCase();
    const contentHit = patterns.some((pattern) => text.includes(pattern));
    if (nameHit || contentHit) hits.push(nameHit ? "<file name withheld>" : name);
  }
  if (hits.length === 0) return 0;

  console.error("device-serial guard: a staged file contains a device serial from the local denylist.");
  console.error("Remove the serial from these files, stage them again, then commit:");
  for (const label of hits) console.error(`  ${label}`);
  return 1;
}

try {
  process.exitCode = run();
} catch (error) {
  console.error(`device-serial guard: ${error.message}`);
  process.exitCode = 1;
}

// Tests for scripts/check-device-serials.mjs. Each test makes a throwaway git repository and runs the guard inside it.
// The serials used here are synthetic: no real device identifier appears in this file.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "check-device-serials.mjs");
const SERIAL = "SYNTH-SERIAL-0001";

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "serial-guard-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makeRepo(t) {
  const repo = join(tempDir(t), "repo");
  mkdirSync(repo);
  const init = spawnSync("git", ["init", "-q"], { cwd: repo });
  assert.equal(init.status, 0, String(init.stderr));
  return repo;
}

function writeFile(dir, name, content) {
  const full = join(dir, name);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function stage(repo, name, content) {
  writeFile(repo, name, content);
  const add = spawnSync("git", ["add", "--", name], { cwd: repo });
  assert.equal(add.status, 0, String(add.stderr));
}

function runGuard(repo, env) {
  return spawnSync(process.execPath, [SCRIPT], { cwd: repo, env, encoding: "utf8" });
}

function withList(repo, listText) {
  // The list sits beside the repository, inside the same throwaway folder, so the cleanup removes it too.
  const listPath = join(dirname(repo), "denylist.txt");
  writeFileSync(listPath, listText);
  return { ...process.env, IRIS_DEVICE_SERIALS: listPath };
}

test("blocks a staged file that contains a listed serial, and names the file but not the serial", (t) => {
  const repo = makeRepo(t);
  stage(repo, "notes/phone.md", `paired phone ${SERIAL}\n`);
  const result = runGuard(repo, withList(repo, `${SERIAL}\n`));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /notes\/phone\.md/);
  assert.doesNotMatch(result.stderr + result.stdout, new RegExp(SERIAL));
});

test("passes when no staged file contains a listed serial", (t) => {
  const repo = makeRepo(t);
  stage(repo, "README.md", "Nothing to see here.\n");
  const result = runGuard(repo, withList(repo, `${SERIAL}\n`));
  assert.equal(result.status, 0, result.stderr);
});

test("checks the staged copy, so an unstaged edit does not block a commit", (t) => {
  const repo = makeRepo(t);
  stage(repo, "log.txt", "clean\n");
  writeFile(repo, "log.txt", `edited, not staged: ${SERIAL}\n`);
  const result = runGuard(repo, withList(repo, `${SERIAL}\n`));
  assert.equal(result.status, 0, result.stderr);
});

test("checks a file whose name contains a space, and withholds a name that contains a serial", (t) => {
  const repo = makeRepo(t);
  stage(repo, "device notes.md", `${SERIAL}\n`);
  const spaced = runGuard(repo, withList(repo, `${SERIAL}\n`));
  assert.equal(spaced.status, 1);
  assert.match(spaced.stderr, /device notes\.md/);

  const repo2 = makeRepo(t);
  stage(repo2, `${SERIAL}.txt`, "no serial in the text\n");
  const named = runGuard(repo2, withList(repo2, `${SERIAL}\n`));
  assert.equal(named.status, 1);
  assert.match(named.stderr, /file name withheld/);
  assert.doesNotMatch(named.stderr, new RegExp(SERIAL));
});

test("skips with a notice when there is no denylist", (t) => {
  const repo = makeRepo(t);
  stage(repo, "phone.md", `${SERIAL}\n`);
  const missing = join(tempDir(t), "absent.txt");
  const result = runGuard(repo, { ...process.env, IRIS_DEVICE_SERIALS: missing });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /skipped/);
});

test("a denylist of blank lines and comments blocks nothing", (t) => {
  const repo = makeRepo(t);
  stage(repo, "notes.md", "ordinary text with words in it\n");
  const result = runGuard(repo, withList(repo, "\n# only a comment\n\n   \n"));
  assert.equal(result.status, 0, result.stderr);
});

test("reads a denylist with Windows line endings", (t) => {
  const repo = makeRepo(t);
  stage(repo, "phone.md", `${SERIAL}\n`);
  const result = runGuard(repo, withList(repo, `# header\r\n${SERIAL}\r\n`));
  assert.equal(result.status, 1);
});

test("ignores entries shorter than six characters, so a short word cannot block every commit", (t) => {
  const repo = makeRepo(t);
  stage(repo, "notes.md", "the cab is parked\n");
  const result = runGuard(repo, withList(repo, "ab\n"));
  assert.equal(result.status, 0, result.stderr);
});

test("matches regardless of letter case", (t) => {
  const repo = makeRepo(t);
  stage(repo, "phone.md", `serial ${SERIAL.toLowerCase()}\n`);
  const result = runGuard(repo, withList(repo, `${SERIAL}\n`));
  assert.equal(result.status, 1);
});

test("reads the default denylist under the home folder when the variable is unset", (t) => {
  const repo = makeRepo(t);
  const home = tempDir(t);
  writeFileSync(join(home, ".iris-device-serials.txt"), `${SERIAL}\n`);
  stage(repo, "phone.md", `${SERIAL}\n`);
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.IRIS_DEVICE_SERIALS;
  const result = runGuard(repo, env);
  assert.equal(result.status, 1);
});

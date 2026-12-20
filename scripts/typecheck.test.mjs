// The typecheck script must check every project in the root tsconfig without emitting. `tsc -b` writes
// JavaScript into each project's outDir, and that overwrote the host's bundled entry on 2026-12-12.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const rootConfig = JSON.parse(await readFile(new URL("../tsconfig.json", import.meta.url), "utf8"));
const checker = await readFile(new URL("./typecheck.mjs", import.meta.url), "utf8");

test("the typecheck script runs the non-emitting checker", () => {
  assert.equal(pkg.scripts.typecheck, "node scripts/typecheck.mjs");
});

test("the checker passes --noEmit and never passes a build flag", () => {
  assert.match(checker, /"--noEmit"/);
  assert.doesNotMatch(checker, /"(-b|--build)"/);
});

test("the checker covers every project reference in the root tsconfig", () => {
  const expected = rootConfig.references.map((ref) => `${ref.path.replace(/^\.\//, "")}/tsconfig.json`);
  const listed = spawnSync(process.execPath, ["scripts/typecheck.mjs", "--list"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
  });
  assert.equal(listed.status, 0, listed.stderr);
  assert.deepEqual(listed.stdout.trim().split("\n"), expected);
});

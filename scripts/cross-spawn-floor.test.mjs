// The cross-spawn floor (Build Plan row 87, S86-48). cross-spawn before 7.1.1 has a Windows command-injection
// advisory, GHSA-w3gc-668g-rf8f. The pnpm override must keep every copy at 7.1.1 or later, and the lockfile must
// mirror it, so a later lockfile refresh cannot slide back below the floor.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PATCHED = [7, 1, 1];
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// The lines under a top-level key such as `overrides:`, up to the next top-level key.
function topLevelBlock(text, key) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line === `${key}:`);
  if (start < 0) return "";
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    body.push(line);
  }
  return body.join("\n");
}

// The cross-spawn override as written, quotes removed, for example ">=7.1.1". Null when there is none.
function crossSpawnOverride(block) {
  const match = block.match(/^\s+cross-spawn:\s*(.+?)\s*$/m);
  return match ? match[1].replace(/^['"]|['"]$/g, "") : null;
}

// The three numbers of a floor spec such as ">=7.1.0". Null for any other spec.
function floorVersion(spec) {
  const match = spec?.match(/^>=(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1).map(Number) : null;
}

function atLeastPatched(version) {
  for (let i = 0; i < PATCHED.length; i++) {
    if (version[i] !== PATCHED[i]) return version[i] > PATCHED[i];
  }
  return true;
}

test("the pnpm override floors cross-spawn at the patched 7.1.1", async () => {
  const workspace = await readFile(join(root, "pnpm-workspace.yaml"), "utf8");
  const spec = crossSpawnOverride(topLevelBlock(workspace, "overrides"));
  const floor = floorVersion(spec);
  assert.ok(floor, `expected a ">=x.y.z" override for cross-spawn, found ${spec ?? "none"}`);
  assert.ok(atLeastPatched(floor), `cross-spawn override "${spec}" is below 7.1.1, the patched release`);
});

test("the lockfile's overrides block mirrors the same cross-spawn floor", async () => {
  const workspace = await readFile(join(root, "pnpm-workspace.yaml"), "utf8");
  const lock = await readFile(join(root, "pnpm-lock.yaml"), "utf8");
  const spec = crossSpawnOverride(topLevelBlock(lock, "overrides"));
  assert.equal(spec, crossSpawnOverride(topLevelBlock(workspace, "overrides")), "lockfile and workspace disagree");
  const floor = floorVersion(spec) ?? [0, 0, 0];
  assert.ok(atLeastPatched(floor), `lockfile override "${spec}" is below 7.1.1, the patched release`);
});

test("every cross-spawn version the lockfile resolves is 7.1.1 or later", async () => {
  const lock = await readFile(join(root, "pnpm-lock.yaml"), "utf8");
  const found = [...new Set([...lock.matchAll(/^ {2}cross-spawn@(\d+\.\d+\.\d+):/gm)].map((m) => m[1]))];
  assert.ok(found.length > 0, "expected cross-spawn entries in pnpm-lock.yaml");
  const below = found.filter((v) => !atLeastPatched(v.split(".").map(Number)));
  assert.deepEqual(below, [], "the lockfile resolves cross-spawn below 7.1.1");
});

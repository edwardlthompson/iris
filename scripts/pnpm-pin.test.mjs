// The pnpm pin (News Bot to-do, 2026-12-22). One pnpm version lives in three places: the packageManager field, the
// pnpm/action-setup pin in each workflow, and the lockfile's packageManagerDependencies entry. A bump must move all
// three together, or CI installs a different pnpm from the one that wrote the lockfile.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const PNPM = "12.30.1";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function readText(path) {
  return (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
}

test(`package.json pins packageManager to pnpm@${PNPM}`, async () => {
  const pkg = JSON.parse(await readText(join(root, "package.json")));
  assert.equal(pkg.packageManager, `pnpm@${PNPM}`);
});

test(`every pnpm/action-setup version pin in the workflows is ${PNPM}`, async () => {
  const dir = join(root, ".github", "workflows");
  const pins = [];
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".yml"))) {
    const text = await readText(join(dir, file));
    for (const match of text.matchAll(/pnpm\/action-setup@[^\n]*\n\s+with:\s*\n\s+version:\s*["']?([\d.]+)/g)) {
      pins.push(`${file} ${match[1]}`);
    }
  }
  assert.ok(pins.length > 0, "expected at least one pnpm/action-setup version pin");
  assert.deepEqual(
    pins.filter((pin) => !pin.endsWith(` ${PNPM}`)),
    [],
    `workflow pins that are not ${PNPM}`,
  );
});

test(`the lockfile resolves pnpm ${PNPM} and keeps no pnpm 12.29.0 entry`, async () => {
  const lock = await readText(join(root, "pnpm-lock.yaml"));
  assert.match(lock, /packageManagerDependencies:\n\s+pnpm:\n\s+specifier: 12\.30\.1\n\s+version: 12\.30\.1\n/);
  assert.ok(lock.includes(`pnpm@${PNPM}:`), `expected a pnpm@${PNPM} package entry in pnpm-lock.yaml`);
  assert.doesNotMatch(lock, /pnpm@12\.29\.0|@pnpm\/exe\.[\w.-]+@12\.29\.0/);
});

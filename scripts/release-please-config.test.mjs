// Release Please must not scan past the 1.6.0 release. When the manifest version has no GitHub release yet (a manual
// bump lands before the release is created), it walks back through history to find the last release. It honours
// "Release-As:" footers on the way, and commit 1ac71e1 (2026-12-10) still carries "Release-As: 1.0.0", which forced
// the 1.0.0 proposals on 2026-12-23 (PR #72 and PR #73). A top-level bootstrap-sha ends that walk at the 1.6.0 release
// commit, so only commits after it count.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The 1.6.0 release commit: the merge of PR #75, which the v1.6.0 tag and GitHub release point at.
const RELEASE_1_6_0 = "25255e91f3dfdcaceafaa911fa0d3722268c3124";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function readConfig() {
  const text = await readFile(join(root, "release-please-config.json"), "utf8");
  return JSON.parse(text.replace(/\r\n/g, "\n"));
}

test("release-please stops its commit scan at the 1.6.0 release commit", async () => {
  const config = await readConfig();
  assert.equal(config["bootstrap-sha"], RELEASE_1_6_0);
});

test("bootstrap-sha is set at the top level, where release-please reads it", async () => {
  const config = await readConfig();
  assert.equal(config.packages?.["."]?.["bootstrap-sha"], undefined);
});

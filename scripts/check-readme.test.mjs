// The README's checks (Sprint 29, row 36): no Tailscale, a Compare link that lands on Appendix E of the product work
// order, a claims table with a status for each claim, and every local link pointing at a file in the repo.
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readme = await readFile(join(root, "README.md"), "utf8");
const statusDoc = await readFile(join(root, "docs/STATUS.md"), "utf8");

test("the README does not mention Tailscale, which is no longer a route", () => {
  assert.doesNotMatch(readme, /tailscale/i);
});

test("the Compare link goes to Appendix E of the product work order, and that heading exists", async () => {
  assert.match(readme, /\]\(docs\/PRODUCT_WORK_ORDER\.md#appendix-e--competitive-ledger\)/);
  const workOrder = await readFile(join(root, "docs/PRODUCT_WORK_ORDER.md"), "utf8");
  assert.match(workOrder, /^# Appendix E — competitive ledger$/m);
});

test("every local link in the README points at a file in the repo", async () => {
  const links = [...readme.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)].map((m) => m[1].split("#")[0]);
  const missing = [];
  for (const link of new Set(links.filter(Boolean))) {
    try {
      await access(join(root, link));
    } catch {
      missing.push(link);
    }
  }
  assert.deepEqual(missing, []);
});

test("docs/STATUS.md sets out each claim with its status and where it is checked", () => {
  assert.match(statusDoc, /^\| Claim\s*\| Status\s*\| Checked by\s*\|$/m);
});

test("every file the claims table names exists", async () => {
  const lines = statusDoc.split("\n");
  const header = lines.findIndex((line) => /^\| Claim\s*\|/.test(line));
  assert.notEqual(header, -1);
  const named = new Set();
  for (let i = header + 2; i < lines.length && lines[i].startsWith("|"); i++) {
    for (const m of lines[i].matchAll(/`([^`]+\.(?:md|ts|js|mjs|java|json))`/g)) named.add(m[1]);
    for (const m of lines[i].matchAll(/\]\(([^)\s]+)\)/g)) named.add(m[1]);
  }
  assert.ok(named.size >= 10, `expected at least 10 named files, found ${named.size}`);
  const missing = [];
  for (const file of named) {
    const target = file.endsWith(".md") && !file.startsWith("docs/") ? join(root, "docs", file) : join(root, file);
    try {
      await access(target);
    } catch {
      missing.push(file);
    }
  }
  assert.deepEqual(missing, []);
});

// Status words (Sprint 30, row 44). A status that names an open check must cite a feature doc that still has an open
// 🔲 item, and every status starts with Built or Not wired. Whether a Built claim is fully checked stays a reading job.
function claimRows(text) {
  const lines = text.split("\n");
  const header = lines.findIndex((line) => /^\| Claim\s*\|/.test(line));
  const rows = [];
  for (let i = header + 2; header >= 0 && i < lines.length && lines[i].startsWith("|"); i++) {
    rows.push(lines[i].split("|").map((cell) => cell.trim()));
  }
  return rows;
}

test("a claim that names an open check cites a feature doc with an open 🔲 item", async () => {
  const mismatches = [];
  for (const cells of claimRows(statusDoc)) {
    const [, , status, checkedBy] = cells;
    const doc = /\]\(([^)]+\.md)\)/.exec(checkedBy);
    if (!doc) continue;
    const namesOpen = /\bopen\b/i.test(status);
    const rel = doc[1].startsWith("docs/") ? doc[1] : `docs/${doc[1]}`;
    const text = await readFile(join(root, rel), "utf8");
    const hasOpen = text.includes("🔲");
    if (namesOpen && !hasOpen) mismatches.push(`${doc[1]}: "${status}"`);
  }
  assert.deepEqual(mismatches, []);
});

test("every claim status starts with Built or Not wired", () => {
  const bad = claimRows(statusDoc)
    .map((cells) => cells[2])
    .filter((status) => !/^(Built|Not wired)\b/.test(status));
  assert.deepEqual(bad, []);
});

// Sprint 39, row 81: the first paragraph names the desktop app, and the legs table lists Codex as setup only.
test("the first paragraph names the desktop app", () => {
  const first = readme.split("\n").find((line) => line.startsWith("**Self-hosted")) ?? "";
  assert.match(first, /desktop app/i);
});

test("the legs table lists Codex as setup only, and does not say it runs prompts", () => {
  const legs = readme.split("\n").filter((line) => /^\| Codex \|/.test(line));
  assert.equal(legs.length, 1, "one Codex row in the legs table");
  assert.match(legs[0], /setup only/i);
  assert.doesNotMatch(legs[0], /runs prompts?/i);
});

#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(here, "catalog.json"), "utf8"));

const args = process.argv.slice(2);
const getArg = (flag) => {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
};

const category = getArg("--category");
const status = getArg("--status");
const adapterPath = getArg("--check-adapter");

const filtered = catalog.traps.filter((t) => {
  if (category && t.category !== category) return false;
  if (status && t.status !== status) return false;
  return true;
});

if (args.includes("--json")) {
  console.log(JSON.stringify({ ...catalog, traps: filtered }, null, 2));
  process.exit(0);
}

if (adapterPath) {
  const mod = await import(pathToFileURL(resolve(adapterPath)).href);
  const fn = mod.default ?? mod.runTrap;
  if (typeof fn !== "function") {
    console.error("Adapter must export a default async function or named runTrap(trap).");
    process.exit(2);
  }
  let failed = 0;
  for (const trap of filtered) {
    const res = await fn(trap);
    const ok = Boolean(res?.passed);
    if (!ok) failed += 1;
    console.log(
      `${ok ? "PASS" : "FAIL"} ${trap.id} [${trap.category}] ${trap.title}${res?.notes ? ` — ${res.notes}` : ""}`,
    );
  }
  console.log(`\nSummary: ${filtered.length - failed}/${filtered.length} passed`);
  process.exit(failed ? 1 : 0);
}

const byCat = new Map();
for (const t of filtered) {
  if (!byCat.has(t.category)) byCat.set(t.category, []);
  byCat.get(t.category).push(t);
}
console.log(`${catalog.name} (schema v${catalog.schemaVersion}) — ${filtered.length} traps`);
for (const [cat, items] of byCat) {
  console.log(`\n[${cat}] (${items.length})`);
  for (const t of items) {
    const badge = t.status === "fixed" ? "FIXED" : "OPEN ";
    console.log(`  ${t.id} ${badge}  ${t.title}`);
  }
}

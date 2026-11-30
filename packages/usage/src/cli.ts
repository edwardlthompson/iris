#!/usr/bin/env node
import { readAntigravityQuotaCli } from "./antigravity.js";
import { readCursorQuota } from "./cursor.js";
import { readGrokQuota } from "./xai.js";
import type { UsageResult } from "./types.js";

function printHuman(r: UsageResult, verbose: boolean): void {
  if (!r.ok) {
    console.error(`${r.product}: ${r.reason}`);
    if (verbose) console.error(`method=${r.method}`);
    return;
  }
  const parts = [`${r.product} ok`];
  if (r.email) parts.push(`email=${r.email}`);
  if (r.d7Left !== null) parts.push(`period_left=${r.d7Left}%`);
  if (r.h5Left !== null) parts.push(`5h_left=${r.h5Left}%`);
  if (r.credits !== null) parts.push(`credits=${r.credits}`);
  if (r.reset7d) parts.push(`reset=${r.reset7d}`);
  if (r.detail) parts.push(r.detail);
  console.log(parts.join(" · "));
  if (verbose) console.log(`method=${r.method}`);
}

async function main(argv: string[]): Promise<number> {
  const json = argv.includes("--json");
  const verbose = argv.includes("-v") || argv.includes("--verbose");
  const product = argv.find((a) => !a.startsWith("-"));
  if (!product || !["cursor", "grok", "antigravity"].includes(product)) {
    console.error("Usage: iris-usage <cursor|grok|antigravity> [--json] [-v]");
    return 2;
  }
  let result: UsageResult;
  if (product === "cursor") result = await readCursorQuota();
  else if (product === "grok") result = await readGrokQuota();
  else result = await readAntigravityQuotaCli();

  if (json) {
    // Never emit secrets; method is source name only.
    console.log(JSON.stringify(result, null, 2));
  } else {
    printHuman(result, verbose);
  }
  return result.ok ? 0 : 1;
}

const code = await main(process.argv.slice(2));
process.exitCode = code;

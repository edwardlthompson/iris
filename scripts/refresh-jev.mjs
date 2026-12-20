#!/usr/bin/env node
/**
 * Upstream JEV capabilities sync script (`pnpm jev:sync`) (#109).
 * Fetches `jevmodel.org` (`llms.txt`, `models.md`, `api.md`, `mcp.md`, `changelog`),
 * updates `packages/host/src/supervisor/jev-capabilities.json` ONLY when valid changes
 * are detected (preserving the committed snapshot on fetch/parse errors), and appends
 * new items to `docs/NEWS_INBOX.md`.
 */

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { diffJevCapabilities, formatNewsInboxEntry, parseJevUpstreamDocs } from "./lib/jev-parse.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SNAPSHOT_PATH = join(ROOT, "packages", "host", "src", "supervisor", "jev-capabilities.json");
const INBOX_PATH = join(ROOT, "docs", "NEWS_INBOX.md");

const UPSTREAM_URLS = {
  llmsTxt: "https://jevmodel.org/llms.txt",
  modelsMd: "https://jevmodel.org/models.md",
  apiMd: "https://jevmodel.org/api.md",
  mcpMd: "https://jevmodel.org/mcp.md",
  changelogMd: "https://jevmodel.org/changelog/",
};

async function fetchTextSafe(url, timeoutMs = 20_000) {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "Iris-JevSync/1.0 (+https://github.com/edwardlthompson/iris)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  }
}

export async function runJevRefresh(opts = {}) {
  const snapshotFile = opts.snapshotPath || SNAPSHOT_PATH;
  const inboxFile = opts.inboxPath || INBOX_PATH;
  const dryRun = Boolean(opts.dryRun);
  const previousSnapshot = JSON.parse(readFileSync(snapshotFile, "utf8"));

  let docs;
  if (opts.fixturesDir) {
    const readFix = (name) => {
      const fp = join(opts.fixturesDir, name);
      return existsSync(fp) ? readFileSync(fp, "utf8") : "";
    };
    docs = {
      llmsTxt: readFix("llms.txt"),
      modelsMd: readFix("models.md"),
      apiMd: readFix("api.md"),
      mcpMd: readFix("mcp.md"),
      changelogMd: readFix("changelog.md"),
    };
  } else {
    const [llmsTxt, modelsMd, apiMd, mcpMd, changelogMd] = await Promise.all([
      fetchTextSafe(UPSTREAM_URLS.llmsTxt),
      fetchTextSafe(UPSTREAM_URLS.modelsMd),
      fetchTextSafe(UPSTREAM_URLS.apiMd),
      fetchTextSafe(UPSTREAM_URLS.mcpMd),
      fetchTextSafe(UPSTREAM_URLS.changelogMd),
    ]);
    docs = { llmsTxt, modelsMd, apiMd, mcpMd, changelogMd };
  }

  const parsed = parseJevUpstreamDocs({
    ...docs,
    previousSnapshot,
    nowIso: opts.nowIso || new Date().toISOString(),
  });

  if (!parsed.ok) {
    return { updated: false, reason: parsed.reason, diffs: [] };
  }

  const diffs = diffJevCapabilities(previousSnapshot, parsed.snapshot);
  const hashesChanged =
    JSON.stringify(previousSnapshot.sourceHashes) !== JSON.stringify(parsed.snapshot.sourceHashes);

  if (diffs.length === 0 && !opts.forceHashes) {
    return { updated: false, reason: hashesChanged ? "hashes_only" : "unchanged", diffs: [] };
  }

  if (!dryRun) {
    writeFileSync(snapshotFile, `${JSON.stringify(parsed.snapshot, null, 2)}\n`, "utf8");
    if (diffs.length > 0 && existsSync(inboxFile)) {
      const dateStr = (opts.nowIso || new Date().toISOString()).slice(0, 10);
      const entry = formatNewsInboxEntry(diffs, dateStr);
      if (entry) appendFileSync(inboxFile, entry, "utf8");
    }
  }

  return { updated: true, diffs, snapshot: parsed.snapshot };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const fixIdx = argv.indexOf("--fixtures");
  const fixturesDir = fixIdx >= 0 && argv[fixIdx + 1] ? resolve(argv[fixIdx + 1]) : undefined;
  runJevRefresh({ dryRun, fixturesDir })
    .then((res) => {
      console.log(
        res.updated
          ? `JEV snapshot updated (${res.diffs.length} capability change(s)): ${res.diffs.join("; ")}`
          : `JEV snapshot kept as-is (${res.reason}).`,
      );
      if (!res.updated && res.reason !== "unchanged" && res.reason !== "hashes_only") {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error("JEV sync error (snapshot preserved):", err);
      process.exitCode = 1;
    });
}

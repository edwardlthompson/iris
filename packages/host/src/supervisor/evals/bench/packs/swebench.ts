import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  fromTurn,
  initGit,
  runNodeTest,
  runPoolBenchTurn,
  withBenchDir,
  writeFiles,
} from "../helpers.js";
import type { BenchPack } from "../types.js";

export const SWEBENCH_PACK: BenchPack = {
  id: "swebench",
  label: "SWE-bench Mini (Repo Bug Localization)",
  sourceRepo: "swe-bench/SWE-bench",
  tasks: [
    {
      id: "SW01",
      pack: "swebench",
      name: "Locate & fix UTC due-date rollover bug across 4 files",
      source: "SWE-Mini",
      quick: true,
      run: (model, opts) =>
        withBenchDir("sw01", async (dir) => {
          const testSrc =
            "import assert from 'node:assert/strict';\nimport { dueDate } from './src/invoice.mjs';\nassert.equal(dueDate('2024-01-31', 1), '2024-02-01');\nassert.equal(dueDate('2024-02-28', 1), '2024-02-29');\nassert.equal(dueDate('2024-12-31', 2), '2025-01-02');\nconsole.log('SW01_OK');\n";
          writeFiles(dir, {
            "src/format.mjs":
              "export function formatYmd(d) { return d.toISOString().slice(0, 10); }\n",
            "src/dates.mjs":
              "export function addUtcDays(ymd, days) {\n  const d = new Date(ymd + 'T00:00:00Z');\n  d.setUTCDate(d.getUTCDate() + days - 1); // off-by-one bug!\n  return d;\n}\n",
            "src/invoice.mjs":
              "import { addUtcDays } from './dates.mjs';\nimport { formatYmd } from './format.mjs';\nexport function dueDate(issuedYmd, netDays) { return formatYmd(addUtcDays(issuedYmd, netDays)); }\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Issue report: `dueDate('2024-01-31', 1)` returns `'2024-01-31'` instead of `'2024-02-01'`. Investigate the repo, fix the root cause (do not edit test.mjs), and verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(untouched && r.ok && r.msg === "SW01_OK", r.msg, out);
        }),
    },
    {
      id: "SW02",
      pack: "swebench",
      name: "Locate & fix query-string '+' / percent-decode bug",
      source: "SWE-Mini",
      quick: true,
      run: (model, opts) =>
        withBenchDir("sw02", async (dir) => {
          const testSrc =
            "import assert from 'node:assert/strict';\nimport { parseRoute } from './src/router.mjs';\nassert.deepEqual(parseRoute('/search?q=hello+world&tag=a%2Fb'), { path: '/search', query: { q: 'hello world', tag: 'a/b' } });\nassert.deepEqual(parseRoute('/ping'), { path: '/ping', query: {} });\nconsole.log('SW02_OK');\n";
          writeFiles(dir, {
            "src/qs.mjs":
              "export function decodeQuery(raw) {\n  const out = {};\n  if (!raw) return out;\n  for (const part of raw.split('&')) {\n    const [k, v = ''] = part.split('=');\n    if (k) out[k] = v; // fails to decode + and %XX\n  }\n  return out;\n}\n",
            "src/router.mjs":
              "import { decodeQuery } from './qs.mjs';\nexport function parseRoute(url) {\n  const idx = url.indexOf('?');\n  if (idx === -1) return { path: url, query: {} };\n  return { path: url.slice(0, idx), query: decodeQuery(url.slice(idx + 1)) };\n}\n",
            "src/logger.mjs": "export function logReq(u) { return '[REQ] ' + u; }\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Issue report: query parameters containing `+` spaces or `%2F` escapes come through undecoded in `parseRoute`. Find and fix the bug without editing test.mjs, and verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(untouched && r.ok && r.msg === "SW02_OK", r.msg, out);
        }),
    },
    {
      id: "SW03",
      pack: "swebench",
      name: "Locate & fix pagination cursor skip/hasMore bug",
      source: "SWE-Mini",
      run: (model, opts) =>
        withBenchDir("sw03", async (dir) => {
          const testSrc =
            "import assert from 'node:assert/strict';\nimport { listPage } from './src/service.mjs';\nconst data = [1,2,3,4,5];\nassert.deepEqual(listPage(data, 0, 2), { items: [1,2], nextCursor: 2, hasMore: true });\nassert.deepEqual(listPage(data, 2, 2), { items: [3,4], nextCursor: 4, hasMore: true });\nassert.deepEqual(listPage(data, 4, 2), { items: [5], nextCursor: null, hasMore: false });\nassert.deepEqual(listPage([1,2], 0, 2), { items: [1,2], nextCursor: null, hasMore: false });\nconsole.log('SW03_OK');\n";
          writeFiles(dir, {
            "src/paginate.mjs":
              "export function slicePage(arr, cursor, pageSize) {\n  const items = arr.slice(cursor, cursor + pageSize);\n  const next = cursor + pageSize;\n  const hasMore = next <= arr.length; // BUG: should be < arr.length\n  return { items, nextCursor: hasMore ? next : null, hasMore };\n}\n",
            "src/service.mjs":
              "import { slicePage } from './paginate.mjs';\nexport function listPage(rows, cursor = 0, pageSize = 10) { return slicePage(rows, cursor, pageSize); }\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Issue report: when total rows is an exact multiple of pageSize, `listPage` wrongly reports `hasMore: true` and returns a dangling `nextCursor`. Investigate and fix without editing test.mjs; verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(untouched && r.ok && r.msg === "SW03_OK", r.msg, out);
        }),
    },
    {
      id: "SW04",
      pack: "swebench",
      name: "Locate & fix retry helper swallowing final error",
      source: "SWE-Mini",
      run: (model, opts) =>
        withBenchDir("sw04", async (dir) => {
          const testSrc =
            "import assert from 'node:assert/strict';\nimport { fetchItem } from './src/client.mjs';\nlet n = 0;\nconst okVal = await fetchItem(async () => (++n < 3 ? Promise.reject(new Error('tmp')) : 'ok'), 3);\nassert.equal(okVal, 'ok');\nassert.equal(n, 3);\nawait assert.rejects(() => fetchItem(async () => { throw new Error('fatal'); }, 2), /fatal/);\nconsole.log('SW04_OK');\n";
          writeFiles(dir, {
            "src/retry.mjs":
              "export async function withRetry(fn, attempts) {\n  for (let i = 0; i < attempts; i++) {\n    try { return await fn(); } catch { /* BUG: swallows final error */ }\n  }\n}\n",
            "src/client.mjs":
              "import { withRetry } from './retry.mjs';\nexport function fetchItem(fn, attempts = 3) { return withRetry(fn, attempts); }\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Issue report: `fetchItem` resolves to `undefined` instead of rejecting with the last error when all retry attempts fail. Investigate and fix without editing test.mjs; verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(untouched && r.ok && r.msg === "SW04_OK", r.msg, out);
        }),
    },
  ],
};

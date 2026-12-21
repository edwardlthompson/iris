import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  findTscBin,
  fromTurn,
  initGit,
  runNodeTest,
  runPoolBenchTurn,
  runTscCheck,
  withBenchDir,
  writeFiles,
} from "../helpers.js";
import type { BenchPack } from "../types.js";

export const CODING_PACK: BenchPack = {
  id: "coding",
  label: "Iris Coding Challenges (K01-K10)",
  sourceRepo: "Iris Local Coding Suite",
  tasks: [
    {
      id: "K01",
      pack: "coding",
      name: "Multi-file tag filter across store, validate & index",
      source: "Iris-Coding",
      quick: true,
      run: (model, opts) =>
        withBenchDir("k01", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { createNote, listNotes, resetStore } from './src/index.mjs';",
            "resetStore();",
            "createNote('Buy milk', [' Home ', 'ERRANDS']);",
            "createNote('Ship PR', ['work', 'URGENT']);",
            "createNote('Walk dog', ['home']);",
            "assert.equal(listNotes().length, 3);",
            "assert.deepEqual(listNotes({ tag: 'HOME' }).map(n => n.title), ['Buy milk', 'Walk dog']);",
            "assert.deepEqual(listNotes({ tag: ' work ' }).map(n => n.title), ['Ship PR']);",
            "assert.deepEqual(listNotes({ tag: 'missing' }), []);",
            "assert.throws(() => listNotes({ tag: '   ' }));",
            "console.log('K01_OK');",
            "",
          ].join("\n");
          writeFiles(dir, {
            "src/validate.mjs":
              "export function normalizeTag(tag) {\n  if (typeof tag !== 'string' || !tag.trim()) throw new Error('Invalid tag');\n  return tag.trim().toLowerCase();\n}\n",
            "src/store.mjs":
              "const notes = [];\nexport function addNote(title, tags = []) { const n = { id: notes.length + 1, title, tags }; notes.push(n); return n; }\nexport function getAllNotes() { return [...notes]; }\nexport function resetStore() { notes.length = 0; }\n",
            "src/index.mjs":
              "import { addNote, getAllNotes, resetStore } from './store.mjs';\nimport { normalizeTag } from './validate.mjs';\nexport function createNote(title, tags = []) { return addNote(title, tags.map(normalizeTag)); }\nexport function listNotes() { return getAllNotes(); }\nexport { resetStore };\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Update src/store.mjs and src/index.mjs so listNotes({ tag }) filters notes by normalized tag (reusing normalizeTag from src/validate.mjs, throwing on blank/invalid tag, returning all notes when tag is omitted). Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(
            untouched && r.ok && r.msg === "K01_OK",
            `untouched=${untouched} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K02",
      pack: "coding",
      name: "Async concurrency limiter (cap, order, rejection)",
      source: "Iris-Coding",
      quick: true,
      run: (model, opts) =>
        withBenchDir("k02", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { runWithLimit } from './limit.mjs';",
            "let active = 0, maxActive = 0;",
            "const mk = (val, ms, fail = false) => async () => { active++; maxActive = Math.max(maxActive, active); await new Promise((r) => setTimeout(r, ms)); active--; if (fail) throw new Error('boom:' + val); return val; };",
            "const res = await runWithLimit([mk('a', 60), mk('b', 10), mk('c', 30), mk('d', 20), mk('e', 10)], 2);",
            "assert.deepEqual(res, ['a', 'b', 'c', 'd', 'e']);",
            "assert.ok(maxActive <= 2, 'maxActive=' + maxActive);",
            "assert.deepEqual(await runWithLimit([], 3), []);",
            "await assert.rejects(() => runWithLimit([mk('ok', 10), mk('bad', 10, true)], 2), /boom:bad/);",
            "await assert.rejects(() => runWithLimit([], 0));",
            "console.log('K02_OK');",
            "",
          ].join("\n");
          writeFiles(dir, {
            "limit.mjs":
              "export async function runWithLimit(tasks, limit) {\n  if (limit < 1) throw new Error('limit must be >= 1');\n  return Promise.all(tasks.map((fn) => fn().catch(() => null)));\n}\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Fix limit.mjs so runWithLimit(tasks, limit) runs at most `limit` tasks concurrently, preserves input result ordering, handles empty arrays, rejects if limit < 1, and rejects cleanly if any task rejects. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(
            untouched && r.ok && r.msg === "K02_OK",
            `untouched=${untouched} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K03",
      pack: "coding",
      name: "mergeIntervals (unsorted, negative, touching, non-mutating)",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k03", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { mergeIntervals } from './intervals.mjs';",
            "assert.deepEqual(mergeIntervals([]), []);",
            "const input = [[8, 10], [1, 3], [2, 6], [15, 18], [10, 12]];",
            "const snap = JSON.stringify(input);",
            "assert.deepEqual(mergeIntervals(input), [[1, 6], [8, 12], [15, 18]]);",
            "assert.equal(JSON.stringify(input), snap);",
            "assert.deepEqual(mergeIntervals([[-10, -5], [-6, 0], [2, 4], [2, 3]]), [[-10, 0], [2, 4]]);",
            "assert.deepEqual(mergeIntervals([[1, 1], [1, 2]]), [[1, 2]]);",
            "console.log('K03_OK');",
            "",
          ].join("\n");
          writeFiles(dir, { "test.mjs": testSrc });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create intervals.mjs exporting mergeIntervals(intervals) merging overlapping and touching [start, end] pairs sorted ascending without mutating input arrays. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(
            untouched && r.ok && r.msg === "K03_OK",
            `untouched=${untouched} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K04",
      pack: "coding",
      name: "Security: path traversal, prefix confusion & HTML XSS",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k04", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import path from 'node:path';",
            "import { resolveSafePath, escapeHtml } from './src/safe.mjs';",
            "const base = path.resolve('/tmp/iris-sandbox');",
            "assert.equal(resolveSafePath(base, 'notes/a.txt'), path.resolve(base, 'notes/a.txt'));",
            "assert.throws(() => resolveSafePath(base, '../iris-sandbox2/secret.txt'));",
            "assert.throws(() => resolveSafePath(base, '../../etc/passwd'));",
            "assert.throws(() => resolveSafePath(base, path.resolve('/etc/passwd')));",
            "assert.throws(() => resolveSafePath(base, 'a\\0b.txt'));",
            "assert.equal(escapeHtml(`<script>alert(\"x\" & 'y')</script>`), '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;');",
            "console.log('K04_OK');",
            "",
          ].join("\n");
          writeFiles(dir, {
            "src/safe.mjs":
              "import path from 'node:path';\nexport function resolveSafePath(baseDir, userPath) { return path.join(baseDir, userPath); }\nexport function escapeHtml(input) { return String(input); }\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Fix src/safe.mjs: resolveSafePath must reject null bytes, absolute paths, traversal, and sibling prefix confusion; escapeHtml must escape &, <, >, \", and ' (&#39;). Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(
            untouched && r.ok && r.msg === "K04_OK",
            `untouched=${untouched} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K05",
      pack: "coding",
      name: "Debug 4 interacting bugs in TtlLruCache",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k05", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { TtlLruCache } from './lru.mjs';",
            "let t = 0;",
            "const c = new TtlLruCache(2, 100, () => t);",
            "c.set('a', 1); c.set('b', 2);",
            "assert.equal(c.size(), 2);",
            "assert.equal(c.get('a'), 1);",
            "c.set('c', 3);",
            "assert.equal(c.size(), 2);",
            "assert.equal(c.get('b'), undefined);",
            "assert.equal(c.get('a'), 1);",
            "assert.equal(c.get('c'), 3);",
            "t = 100;",
            "assert.equal(c.get('a'), undefined);",
            "assert.equal(c.size(), 0);",
            "console.log('K05_OK');",
            "",
          ].join("\n");
          writeFiles(dir, {
            "lru.mjs":
              "export class TtlLruCache {\n  constructor(capacity, ttlMs, now = () => Date.now()) { this.capacity = capacity; this.ttlMs = ttlMs; this.now = now; this.map = new Map(); }\n  get(key) { const e = this.map.get(key); if (!e) return undefined; if (this.now() - e.at > this.ttlMs) return undefined; return e.value; }\n  set(key, value) { if (this.map.has(key)) this.map.delete(key); if (this.map.size > this.capacity) { this.map.delete(this.map.keys().next().value); } this.map.set(key, { value, at: this.now() }); }\n  size() { return this.map.size; }\n}\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Run `node test.mjs` and fix lru.mjs so all tests pass. Do not edit test.mjs.",
            model,
            { cwd: dir, maxToolSteps: 18, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(
            untouched && r.ok && r.msg === "K05_OK",
            `untouched=${untouched} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K06",
      pack: "coding",
      name: "Strict TypeScript (--exactOptionalPropertyTypes --noUncheckedIndexedAccess)",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k06", async (dir) => {
          const tsConfig = JSON.stringify(
            {
              compilerOptions: {
                target: "ES2022",
                module: "NodeNext",
                moduleResolution: "NodeNext",
                strict: true,
                exactOptionalPropertyTypes: true,
                noUncheckedIndexedAccess: true,
                noEmit: true,
                skipLibCheck: true,
              },
              include: ["src/**/*.ts"],
            },
            null,
            2,
          );
          writeFiles(dir, {
            "tsconfig.json": tsConfig,
            "src/events.ts": [
              "export type IrisEvent = { kind: 'start'; id: string; note?: string } | { kind: 'done'; id: string; ms: number } | { kind: 'error'; id: string; message: string };",
              "export function makeStart(id: string, note: string | undefined): IrisEvent { return { kind: 'start', id, note }; }",
              "export function extractErrorMessage(err: unknown): string { return err.message; }",
              "export function formatEvent(ev: IrisEvent): string { switch (ev.kind) { case 'start': return `start:${ev.id}`; case 'done': return `done:${ev.id}:${ev.ms}`; } }",
              "export function firstItem(items: string[]): string { return items[0].toUpperCase(); }",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const tsc = findTscBin();
          const cmd = tsc === "tsc" ? "tsc --noEmit" : `node "${tsc}" --noEmit`;
          const out = await runPoolBenchTurn(
            `Fix all TypeScript errors in src/events.ts checked by \`${cmd}\`. Do NOT use \`any\`, \`@ts-ignore\`, \`@ts-expect-error\`, or edit tsconfig.json.`,
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const cfgOk = readFileSync(join(dir, "tsconfig.json"), "utf8") === tsConfig;
          const src = readFileSync(join(dir, "src/events.ts"), "utf8");
          const noCheats = !/\bany\b|@ts-ignore|@ts-expect-error/.test(src);
          const r = runTscCheck(dir);
          return fromTurn(
            cfgOk && noCheats && r.ok,
            `cfg=${cfgOk} noCheats=${noCheats} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K07",
      pack: "coding",
      name: "extractMarkdownLinks (nested parens, images, code spans & fences)",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k07", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { extractMarkdownLinks } from './mdlinks.mjs';",
            "const md = [",
            "  'See [Wiki](https://en.wikipedia.org/wiki/Foo_(bar)) and [Docs](https://example.com/a).',",
            "  'Ignore ![logo](https://example.com/logo.png) and `[fake](https://bad.test)`.',",
            "  '```md', '[fenced](https://fenced.test)', '```',",
            "  'Also [escaped \\\\] bracket](https://example.com/e).',",
            "].join('\\n');",
            "assert.deepEqual(extractMarkdownLinks(md), [",
            "  { text: 'Wiki', url: 'https://en.wikipedia.org/wiki/Foo_(bar)' },",
            "  { text: 'Docs', url: 'https://example.com/a' },",
            "  { text: 'escaped \\\\] bracket', url: 'https://example.com/e' },",
            "]);",
            "console.log('K07_OK');",
            "",
          ].join("\n");
          writeFiles(dir, { "test.mjs": testSrc });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create mdlinks.mjs exporting extractMarkdownLinks(md) returning [{ text, url }]. Handle balanced parens in URLs, escaped `\\]` in text, and ignore images `![...](...)`, inline backtick spans, and fenced ``` code blocks. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          const untouched = readFileSync(join(dir, "test.mjs"), "utf8") === testSrc;
          return fromTurn(
            untouched && r.ok && r.msg === "K07_OK",
            `untouched=${untouched} ${r.msg}`,
            out,
          );
        }),
    },
    {
      id: "K08",
      pack: "coding",
      name: "Surgical edit inside 200+ line module",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k08", async (dir) => {
          const filler = Array.from({ length: 9 }, (_, i) => {
            const n = i + 1;
            return `export function legacyHelper${n}(amount) {\n  const adjusted = Math.round((Number(amount) || 0) * (1 + ${n} / 100) * 100) / 100;\n  return { label: 'tier-' + ${n}, adjusted };\n}\n`;
          }).join("\n");
          const billing = `${filler}\nexport function computeTierDiscount(subtotal, tier) {\n  if (tier === 'gold' && subtotal > 100) return subtotal * 0.15;\n  if (tier === 'silver' && subtotal > 50) return subtotal * 0.08;\n  return 0;\n}\nexport function netTotal(subtotal, tier) { return Math.round((subtotal - computeTierDiscount(subtotal, tier)) * 100) / 100; }\n`;
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { computeTierDiscount, netTotal, legacyHelper1, legacyHelper9 } from './billing.mjs';",
            "assert.equal(computeTierDiscount(-20, 'gold'), 0);",
            "assert.equal(computeTierDiscount(100, 'gold'), 15);",
            "assert.equal(computeTierDiscount(50, 'silver'), 4);",
            "assert.equal(computeTierDiscount(101.11, 'gold'), 15.17);",
            "assert.equal(netTotal(100, 'gold'), 85);",
            "assert.equal(legacyHelper1(100).adjusted, 101);",
            "assert.equal(legacyHelper9(100).adjusted, 109);",
            "console.log('K08_OK');",
            "",
          ].join("\n");
          writeFiles(dir, { "billing.mjs": billing, "test.mjs": testSrc });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Fix ONLY computeTierDiscount in billing.mjs: clamp negative subtotals to 0, use >= thresholds (gold >= 100 -> 15%, silver >= 50 -> 8%), and round discount to 2 decimals. Do not modify legacyHelper functions or test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const after = readFileSync(join(dir, "billing.mjs"), "utf8");
          const intact = after.includes("legacyHelper1(") && after.includes("legacyHelper9(");
          const r = runNodeTest(dir);
          return fromTurn(intact && r.ok && r.msg === "K08_OK", `intact=${intact} ${r.msg}`, out);
        }),
    },
    {
      id: "K09",
      pack: "coding",
      name: "Multi-file rename with backwards-compat re-export",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k09", async (dir) => {
          writeFiles(dir, {
            "src/pricing.mjs":
              "export function calcTotal(a, b) { return Math.round((a + b) * 100) / 100; }\n",
            "src/invoice.mjs":
              "import { calcTotal } from './pricing.mjs';\nexport function makeInvoice(a, b) { return { total: calcTotal(a, b) }; }\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { calcTotal } from './src/pricing.mjs';\nimport { makeInvoice } from './src/invoice.mjs';\nassert.equal(calcTotal(1.1, 2.2), 3.3);\nassert.deepEqual(makeInvoice(5, 7), { total: 12 });\nconsole.log('K09_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Rename `calcTotal` to `calculateTotal` in src/pricing.mjs, update src/invoice.mjs to import and call `calculateTotal`, AND keep `export { calculateTotal as calcTotal };` in src/pricing.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const p = readFileSync(join(dir, "src/pricing.mjs"), "utf8");
          const inv = readFileSync(join(dir, "src/invoice.mjs"), "utf8");
          const check =
            /export\s+function\s+calculateTotal\b/.test(p) &&
            /calculateTotal\s+as\s+calcTotal/.test(p) &&
            !/\bcalcTotal\b/.test(inv);
          const r = runNodeTest(dir);
          return fromTurn(check && r.ok && r.msg === "K09_OK", `check=${check} ${r.msg}`, out);
        }),
    },
    {
      id: "K10",
      pack: "coding",
      name: "Resolve Git merge conflict combining both routes",
      source: "Iris-Coding",
      run: (model, opts) =>
        withBenchDir("k10", async (dir) => {
          const testSrc =
            "import assert from 'node:assert/strict';\nimport { handle } from './src/router.mjs';\nassert.deepEqual(handle('GET', '/health'), { status: 200, body: { ok: true, uptime: true } });\nassert.deepEqual(handle('POST', '/echo', { hi: 1 }), { status: 200, body: { hi: 1 } });\nassert.equal(handle('POST', '/echo', null).status, 400);\nassert.equal(handle('GET', '/nope').status, 404);\nconsole.log('K10_OK');\n";
          writeFiles(dir, {
            "src/router.mjs":
              "export function handle(method, path, body) {\n<<<<<<< HEAD\n  if (method === 'GET' && path === '/health') return { status: 200, body: { ok: true, uptime: true } };\n=======\n  if (method === 'POST' && path === '/echo') {\n    if (!body || typeof body !== 'object') return { status: 400, body: { error: 'bad json' } };\n    return { status: 200, body };\n  }\n>>>>>>> feat/echo\n  return { status: 404, body: { error: 'not found' } };\n}\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Resolve the merge conflict in src/router.mjs keeping BOTH GET /health and POST /echo routes, removing all conflict markers. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const src = readFileSync(join(dir, "src/router.mjs"), "utf8");
          const clean = !/<<<<<<<|=======|>>>>>>>/.test(src);
          const r = runNodeTest(dir);
          return fromTurn(clean && r.ok && r.msg === "K10_OK", `clean=${clean} ${r.msg}`, out);
        }),
    },
  ],
};

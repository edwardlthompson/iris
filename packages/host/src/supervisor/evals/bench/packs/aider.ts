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

export const AIDER_PACK: BenchPack = {
  id: "aider",
  label: "Aider Polyglot (Multi-file Refactor)",
  sourceRepo: "Aider-AI/aider",
  tasks: [
    {
      id: "AD01",
      pack: "aider",
      name: "Extract hardcoded tax rate constant across 3 files",
      source: "Aider-Refactor",
      quick: true,
      run: (model, opts) =>
        withBenchDir("ad01", async (dir) => {
          writeFiles(dir, {
            "src/a.mjs": "export const totalA = (p) => Math.round(p * 1.07 * 100) / 100;\n",
            "src/b.mjs": "export const totalB = (p) => Math.round(p * 1.07 * 100) / 100;\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { TAX_RATE } from './src/constants.mjs';\nimport { totalA } from './src/a.mjs';\nimport { totalB } from './src/b.mjs';\nassert.equal(TAX_RATE, 0.07);\nassert.equal(totalA(100), 107);\nassert.equal(totalB(200), 214);\nconsole.log('AD01_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create src/constants.mjs exporting `TAX_RATE = 0.07` and update src/a.mjs and src/b.mjs to import and use it instead of `1.07`. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const a = readFileSync(join(dir, "src/a.mjs"), "utf8");
          const b = readFileSync(join(dir, "src/b.mjs"), "utf8");
          const r = runNodeTest(dir);
          return fromTurn(
            a.includes("TAX_RATE") && b.includes("TAX_RATE") && r.ok && r.msg === "AD01_OK",
            r.msg,
            out,
          );
        }),
    },
    {
      id: "AD02",
      pack: "aider",
      name: "Migrate callback-style API to async/await Promises",
      source: "Aider-Refactor",
      quick: true,
      run: (model, opts) =>
        withBenchDir("ad02", async (dir) => {
          writeFiles(dir, {
            "src/api.mjs":
              "export function loadUser(id, cb) {\n  if (!id) return cb(new Error('missing id'));\n  setTimeout(() => cb(null, { id, role: 'member' }), 5);\n}\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { loadUser } from './src/api.mjs';\nassert.deepEqual(await loadUser(42), { id: 42, role: 'member' });\nawait assert.rejects(() => loadUser(0), /missing id/);\nconsole.log('AD02_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Convert loadUser in src/api.mjs from callback style to return a Promise (async-compatible). Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "AD02_OK", r.msg, out);
        }),
    },
    {
      id: "AD03",
      pack: "aider",
      name: "Convert CommonJS module to clean ESM exports",
      source: "Aider-Migrate",
      run: (model, opts) =>
        withBenchDir("ad03", async (dir) => {
          writeFiles(dir, {
            "src/math.mjs":
              "function add(a, b) { return a + b; }\nfunction mul(a, b) { return a * b; }\nmodule.exports = { add, mul };\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { add, mul } from './src/math.mjs';\nassert.equal(add(3, 4), 7);\nassert.equal(mul(3, 4), 12);\nconsole.log('AD03_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Convert src/math.mjs from CommonJS (`module.exports`) to named ESM exports. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const src = readFileSync(join(dir, "src/math.mjs"), "utf8");
          const r = runNodeTest(dir);
          return fromTurn(
            !src.includes("module.exports") && r.ok && r.msg === "AD03_OK",
            r.msg,
            out,
          );
        }),
    },
    {
      id: "AD04",
      pack: "aider",
      name: "Add optional config defaults without breaking positional callers",
      source: "Aider-Compat",
      run: (model, opts) =>
        withBenchDir("ad04", async (dir) => {
          writeFiles(dir, {
            "src/slug.mjs":
              "export function slugify(text) {\n  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');\n}\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { slugify } from './src/slug.mjs';\nassert.equal(slugify('Hello World!'), 'hello-world');\nassert.equal(slugify('Hello World!', { sep: '_' }), 'hello_world');\nassert.equal(slugify('Hello World!', { maxLen: 5 }), 'hello');\nconsole.log('AD04_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Update slugify(text, opts = {}) in src/slug.mjs to support `sep` (default '-') and `maxLen` (optional max length, trimming trailing separator). Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "AD04_OK", r.msg, out);
        }),
    },
    {
      id: "AD05",
      pack: "aider",
      name: "Fix edge-case CSV parser with quotes, escapes & trailing comma",
      source: "Aider-Edge",
      run: (model, opts) =>
        withBenchDir("ad05", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { parseCsvLine } from './csv.mjs';",
              "assert.deepEqual(parseCsvLine('a,b,c'), ['a','b','c']);",
              "assert.deepEqual(parseCsvLine('\"hello, world\",2,\"x\"'), ['hello, world','2','x']);",
              "assert.deepEqual(parseCsvLine('\"a\"\"b\",c'), ['a\"b','c']);",
              "assert.deepEqual(parseCsvLine('a,,c,'), ['a','','c','']);",
              "assert.deepEqual(parseCsvLine(''), ['']);",
              "console.log('AD05_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create csv.mjs exporting parseCsvLine(line) so `node test.mjs` passes all assertions. Do not edit test.mjs.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "AD05_OK", r.msg, out);
        }),
    },
    {
      id: "AD06",
      pack: "aider",
      name: "Fix floating-point, empty-array & negative-qty bugs in pricing",
      source: "Aider-Edge",
      run: (model, opts) =>
        withBenchDir("ad06", async (dir) => {
          writeFiles(dir, {
            "pricing.mjs":
              "export function sumCents(items) { return items.reduce((a, b) => a + b.price * b.qty, 0); }\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { sumCents } from './pricing.mjs';\nassert.equal(sumCents([]), 0);\nassert.equal(sumCents([{price:0.1,qty:1},{price:0.2,qty:1}]), 0.3);\nassert.throws(() => sumCents([{price:5,qty:-1}]));\nassert.equal(sumCents([{price:19.99,qty:3}]), 59.97);\nconsole.log('AD06_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Fix pricing.mjs so sumCents handles empty arrays, avoids float drift (round to 2 decimals), and throws Error on negative qty. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "AD06_OK", r.msg, out);
        }),
    },
  ],
};

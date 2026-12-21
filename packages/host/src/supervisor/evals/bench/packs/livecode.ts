import {
  fromTurn,
  initGit,
  runNodeTest,
  runPoolBenchTurn,
  withBenchDir,
  writeFiles,
} from "../helpers.js";
import type { BenchPack } from "../types.js";

export const LIVECODE_PACK: BenchPack = {
  id: "livecode",
  label: "LiveCodeBench (Fresh Algorithms)",
  sourceRepo: "LiveCodeBench/LiveCodeBench",
  tasks: [
    {
      id: "LC01",
      pack: "livecode",
      name: "Topological sort with cycle detection",
      source: "LiveCode",
      quick: true,
      run: (model, opts) =>
        withBenchDir("lc01", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { topoSort } from './topo.mjs';",
              "const order = topoSort(['a','b','c','d'], [['a','b'],['a','c'],['b','d'],['c','d']]);",
              "assert.equal(order.length, 4);",
              "assert.ok(order.indexOf('a') < order.indexOf('b'));",
              "assert.ok(order.indexOf('a') < order.indexOf('c'));",
              "assert.ok(order.indexOf('b') < order.indexOf('d'));",
              "assert.ok(order.indexOf('c') < order.indexOf('d'));",
              "assert.throws(() => topoSort(['a','b'], [['a','b'],['b','a']]));",
              "assert.deepEqual(topoSort([], []), []);",
              "console.log('LC01_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create topo.mjs exporting topoSort(nodes, edges) where each edge [u, v] means u must precede v. Throw an Error if a cycle exists. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "LC01_OK", r.msg, out);
        }),
    },
    {
      id: "LC02",
      pack: "livecode",
      name: "Arithmetic expression evaluator (precedence + parens)",
      source: "LiveCode",
      quick: true,
      run: (model, opts) =>
        withBenchDir("lc02", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { evalExpr } from './expr.mjs';",
              "assert.equal(evalExpr('2 + 3 * 4'), 14);",
              "assert.equal(evalExpr('(2 + 3) * 4'), 20);",
              "assert.equal(evalExpr('10 - 2 - 3'), 5);",
              "assert.equal(evalExpr('8 / 2 * (2 + 2)'), 16);",
              "assert.equal(evalExpr('-5 + 12'), 7);",
              "assert.throws(() => evalExpr('1 / 0'));",
              "console.log('LC02_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create expr.mjs exporting evalExpr(expr) supporting +, -, *, /, unary minus, parentheses, and whitespace — WITHOUT using `eval` or `new Function`. Throw on division by zero. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 14, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "LC02_OK", r.msg, out);
        }),
    },
    {
      id: "LC03",
      pack: "livecode",
      name: "Token-bucket rate limiter with injectable clock",
      source: "LiveCode",
      run: (model, opts) =>
        withBenchDir("lc03", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { TokenBucket } from './bucket.mjs';",
              "let t = 0;",
              "const b = new TokenBucket({ capacity: 3, refillPerSec: 1, now: () => t });",
              "assert.equal(b.take(), true);",
              "assert.equal(b.take(), true);",
              "assert.equal(b.take(), true);",
              "assert.equal(b.take(), false);",
              "t = 2000;",
              "assert.equal(b.take(2), true);",
              "assert.equal(b.take(), false);",
              "t = 99000;",
              "assert.equal(b.take(4), false); // capped at capacity 3",
              "assert.equal(b.take(3), true);",
              "console.log('LC03_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create bucket.mjs exporting TokenBucket({ capacity, refillPerSec, now }) with take(n = 1) returning boolean. Cap refilled tokens at capacity. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "LC03_OK", r.msg, out);
        }),
    },
    {
      id: "LC04",
      pack: "livecode",
      name: "deepEqual handling NaN, arrays, key order & cycles",
      source: "LiveCode",
      run: (model, opts) =>
        withBenchDir("lc04", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { deepEqual } from './eq.mjs';",
              "assert.equal(deepEqual(NaN, NaN), true);",
              "assert.equal(deepEqual({ a: 1, b: [2, 3] }, { b: [2, 3], a: 1 }), true);",
              "assert.equal(deepEqual({ a: 1 }, { a: 1, b: undefined }), false);",
              "assert.equal(deepEqual([1, 2], { 0: 1, 1: 2 }), false);",
              "const c1 = {}; c1.self = c1; const c2 = {}; c2.self = c2;",
              "assert.equal(deepEqual(c1, c2), true);",
              "console.log('LC04_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create eq.mjs exporting deepEqual(a, b) handling NaN, arrays vs objects, unordered keys, undefined-key distinction, and circular references. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "LC04_OK", r.msg, out);
        }),
    },
    {
      id: "LC05",
      pack: "livecode",
      name: "Safe JSON path getter (dot + bracket + prototype guard)",
      source: "LiveCode",
      run: (model, opts) =>
        withBenchDir("lc05", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { getPath } from './jpath.mjs';",
              "const data = { a: { b: [{ c: 99 }, { c: 0 }] } };",
              "assert.equal(getPath(data, 'a.b[0].c'), 99);",
              "assert.equal(getPath(data, 'a.b[1].c', 7), 0);",
              "assert.equal(getPath(data, 'a.missing.x', 'fb'), 'fb');",
              "assert.equal(getPath(data, '__proto__.polluted', 'safe'), 'safe');",
              "assert.equal(getPath(data, 'constructor.name', 'safe'), 'safe');",
              "console.log('LC05_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create jpath.mjs exporting getPath(obj, path, fallback) supporting dot and [index] segments, returning fallback when missing (not for falsy 0), and blocking __proto__/constructor/prototype segments. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "LC05_OK", r.msg, out);
        }),
    },
    {
      id: "LC06",
      pack: "livecode",
      name: "Longest common subsequence length (LCS)",
      source: "LiveCode",
      run: (model, opts) =>
        withBenchDir("lc06", async (dir) => {
          writeFiles(dir, {
            "test.mjs": [
              "import assert from 'node:assert/strict';",
              "import { lcsLength } from './lcs.mjs';",
              "assert.equal(lcsLength('abcde', 'ace'), 3);",
              "assert.equal(lcsLength('abc', 'abc'), 3);",
              "assert.equal(lcsLength('abc', 'def'), 0);",
              "assert.equal(lcsLength('', 'abc'), 0);",
              "assert.equal(lcsLength('AGGTAB', 'GXTXAYB'), 4);",
              "console.log('LC06_OK');",
              "",
            ].join("\n"),
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create lcs.mjs exporting lcsLength(a, b) returning the length of the longest common subsequence of strings a and b. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "LC06_OK", r.msg, out);
        }),
    },
  ],
};

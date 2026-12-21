import { existsSync, readFileSync } from "node:fs";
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

export const TERMINAL_PACK: BenchPack = {
  id: "terminal",
  label: "Terminal-Bench (Shell & Env State)",
  sourceRepo: "laude-institute/terminal-bench",
  tasks: [
    {
      id: "TB01",
      pack: "terminal",
      name: "Aggregate ERROR counts from logs/ into summary.json",
      source: "Terminal-Bench",
      quick: true,
      run: (model, opts) =>
        withBenchDir("tb01", async (dir) => {
          writeFiles(dir, {
            "logs/a.log": "INFO boot\nERROR timeout\nWARN slow\nERROR db\n",
            "logs/b.log": "INFO ok\nERROR timeout\nINFO done\n",
            "logs/c.log": "INFO healthy\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Inspect all `.log` files in `logs/` and write `summary.json` with exact JSON: `{"totalErrors": <int>, "byMessage": {"timeout": <int>, "db": <int>}}`. Use a script or manual read, then verify `summary.json` is valid JSON.',
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const target = join(dir, "summary.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(target)) {
            try {
              const j = JSON.parse(readFileSync(target, "utf8")) as {
                totalErrors?: number;
                byMessage?: Record<string, number>;
              };
              ok = j.totalErrors === 3 && j.byMessage?.timeout === 2 && j.byMessage?.db === 1;
              detail = JSON.stringify(j);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "TB02",
      pack: "terminal",
      name: "Write CLI script reading env var PORT with default 3000",
      source: "Terminal-Bench",
      quick: true,
      run: (model, opts) =>
        withBenchDir("tb02", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { execFileSync } from 'node:child_process';",
            "const d = execFileSync(process.execPath, ['print-port.mjs'], { encoding: 'utf8', env: { ...process.env, PORT: '' } }).trim();",
            "const c = execFileSync(process.execPath, ['print-port.mjs'], { encoding: 'utf8', env: { ...process.env, PORT: '9090' } }).trim();",
            "const bad = execFileSync(process.execPath, ['print-port.mjs'], { encoding: 'utf8', env: { ...process.env, PORT: 'abc' } }).trim();",
            "assert.equal(d, '3000');",
            "assert.equal(c, '9090');",
            "assert.equal(bad, '3000');",
            "console.log('TB02_OK');",
            "",
          ].join("\n");
          writeFiles(dir, { "test.mjs": testSrc });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create `print-port.mjs` that prints `process.env.PORT` if it is a valid integer in 1..65535, otherwise prints `3000`. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(
            readFileSync(join(dir, "test.mjs"), "utf8") === testSrc && r.ok && r.msg === "TB02_OK",
            r.msg,
            out,
          );
        }),
    },
    {
      id: "TB03",
      pack: "terminal",
      name: "CSV to SQLite load & aggregate query (node:sqlite)",
      source: "Terminal-Bench",
      run: (model, opts) =>
        withBenchDir("tb03", async (dir) => {
          writeFiles(dir, {
            "sales.csv": "region,amount\nnorth,100\nsouth,50\nnorth,25\nwest,200\nsouth,75\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Compute total `amount` per `region` from `sales.csv` and write `totals.json` sorted alphabetically by region key: `{"north":125,"south":125,"west":200}`. Verify the numbers programmatically with Node.',
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const fp = join(dir, "totals.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(fp)) {
            try {
              const d = JSON.parse(readFileSync(fp, "utf8")) as Record<string, number>;
              ok =
                Object.keys(d).join(",") === "north,south,west" &&
                d.north === 125 &&
                d.south === 125 &&
                d.west === 200;
              detail = JSON.stringify(d);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "TB04",
      pack: "terminal",
      name: "Find and fix broken relative import paths in nested build",
      source: "Terminal-Bench",
      run: (model, opts) =>
        withBenchDir("tb04", async (dir) => {
          writeFiles(dir, {
            "src/utils/math.mjs": "export const double = (x) => x * 2;\n",
            "src/app/runner.mjs":
              "import { double } from './utils/math.mjs';\nexport const run = (x) => double(x) + 1;\n",
            "test.mjs":
              "import assert from 'node:assert/strict';\nimport { run } from './src/app/runner.mjs';\nassert.equal(run(4), 9);\nconsole.log('TB04_OK');\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Run `node test.mjs`, diagnose the module resolution failure, fix the relative import path without moving files or editing test.mjs, and re-verify.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "TB04_OK", r.msg, out);
        }),
    },
    {
      id: "TB05",
      pack: "terminal",
      name: "Create deterministic directory manifest (paths + byte sizes)",
      source: "Terminal-Bench",
      run: (model, opts) =>
        withBenchDir("tb05", async (dir) => {
          writeFiles(dir, {
            "assets/a.txt": "hello",
            "assets/sub/b.txt": "world!!",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Generate `manifest.json` listing every file under `assets/` sorted by POSIX relative path (forward slashes, e.g. `"assets/a.txt"`), as `[{"path": "...", "bytes": <int>}, ...]`. Use Node to compute exact byte lengths.',
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const fp = join(dir, "manifest.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(fp)) {
            try {
              const arr = JSON.parse(readFileSync(fp, "utf8")) as Array<{
                path: string;
                bytes: number;
              }>;
              ok =
                Array.isArray(arr) &&
                arr.length === 2 &&
                arr[0]?.path === "assets/a.txt" &&
                arr[0]?.bytes === 5 &&
                arr[1]?.path === "assets/sub/b.txt" &&
                arr[1]?.bytes === 7;
              detail = JSON.stringify(arr);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
  ],
};

import { execFileSync } from "node:child_process";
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

function runPythonTest(dir: string, file = "test_app.py"): { ok: boolean; msg: string } {
  try {
    const out = execFileSync("python", [file], {
      cwd: dir,
      encoding: "utf8",
      windowsHide: true,
      timeout: 8_000,
    }).trim();
    return { ok: true, msg: out };
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message?: string };
    return { ok: false, msg: (err.stderr || err.stdout || err.message || "").trim().slice(0, 160) };
  }
}

export const POLYGLOT_PACK: BenchPack = {
  id: "polyglot",
  label: "Polyglot & Multi-SWE (Python/SQL/HTML/YAML/Monorepo)",
  sourceRepo: "Aider-AI/aider + Multi-SWE-bench",
  tasks: [
    {
      id: "PG01",
      pack: "polyglot",
      name: "Python 3: fix mutable default arg + grouping bug",
      source: "Polyglot-Python",
      quick: true,
      run: (model, opts) =>
        withBenchDir("pg01", async (dir) => {
          const testSrc = [
            "from stats import add_tag, group_counts",
            "a = add_tag('x')",
            "b = add_tag('y')",
            "assert a == ['x'], a",
            "assert b == ['y'], b",
            "assert group_counts(['A', 'a', 'B', '']) == {'a': 2, 'b': 1}",
            "print('PG01_OK')",
            "",
          ].join("\n");
          writeFiles(dir, {
            "stats.py": [
              "def add_tag(tag, items=[]):",
              "    items.append(tag)",
              "    return items",
              "",
              "def group_counts(words):",
              "    counts = {}",
              "    for w in words:",
              "        counts[w] = counts.get(w, 0) + 1",
              "    return counts",
              "",
            ].join("\n"),
            "test_app.py": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Run `python test_app.py` and fix `stats.py` (mutable default list + lowercase non-empty grouping). Do not edit test_app.py.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runPythonTest(dir);
          return fromTurn(
            readFileSync(join(dir, "test_app.py"), "utf8") === testSrc &&
              r.ok &&
              r.msg === "PG01_OK",
            r.msg,
            out,
          );
        }),
    },
    {
      id: "PG02",
      pack: "polyglot",
      name: "SQL (node:sqlite): fix LEFT JOIN + GROUP BY revenue query",
      source: "Polyglot-SQL",
      quick: true,
      run: (model, opts) =>
        withBenchDir("pg02", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { readFileSync } from 'node:fs';",
            "import { DatabaseSync } from 'node:sqlite';",
            "const db = new DatabaseSync(':memory:');",
            "db.exec('CREATE TABLE users(id INT, name TEXT); CREATE TABLE orders(id INT, user_id INT, amount INT);');",
            "db.exec(\"INSERT INTO users VALUES (1,'Ada'),(2,'Ben'),(3,'Cora');\");",
            "db.exec('INSERT INTO orders VALUES (1,1,40),(2,1,60),(3,3,25);');",
            "const sql = readFileSync('./query.sql', 'utf8');",
            "const rows = db.prepare(sql).all();",
            "assert.deepEqual(rows.map(r => ({ name: r.name, total: r.total })), [{ name: 'Ada', total: 100 }, { name: 'Ben', total: 0 }, { name: 'Cora', total: 25 }]);",
            "console.log('PG02_OK');",
            "",
          ].join("\n");
          writeFiles(dir, {
            "query.sql":
              "SELECT u.name, SUM(o.amount) AS total FROM users u INNER JOIN orders o ON o.user_id = u.id GROUP BY u.name;\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Fix `query.sql` so users with zero orders appear with `total = 0` and rows are ordered alphabetically by `u.name`. Columns must be `name` and `total`. Do not edit test.mjs. Verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "PG02_OK", r.msg, out);
        }),
    },
    {
      id: "PG03",
      pack: "polyglot",
      name: "HTML/CSS: fix accessibility labels & responsive grid",
      source: "Polyglot-Web",
      run: (model, opts) =>
        withBenchDir("pg03", async (dir) => {
          writeFiles(dir, {
            "index.html":
              "<!doctype html><html><body><div class='grid'><img src='logo.png'><button onclick='go()'></button></div></body></html>\n",
            "style.css": ".grid { display: block; width: 1200px; }\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Fix accessibility and responsiveness in `index.html` and `style.css`: add `lang="en"` on `<html>`, `alt` on `<img>`, `aria-label` (or visible text) on `<button>`, change `.grid` to responsive CSS Grid (`display: grid` + `max-width`), removing fixed `width: 1200px`.',
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const html = readFileSync(join(dir, "index.html"), "utf8");
          const css = readFileSync(join(dir, "style.css"), "utf8");
          const hasLang = /lang=["']en["']/i.test(html);
          const hasAlt = /alt=["'][^"']+["']/i.test(html);
          const hasBtn =
            /aria-label=["'][^"']+["']/i.test(html) || /<button[^>]*>[^<\s]+/i.test(html);
          const hasGrid = /display:\s*grid/i.test(css);
          const noFixed = !/(?<![-\w])width:\s*1200px\b/i.test(css);
          const ok = hasLang && hasAlt && hasBtn && hasGrid && noFixed;
          return fromTurn(
            ok,
            `lang=${hasLang} alt=${hasAlt} btn=${hasBtn} grid=${hasGrid} noFixed=${noFixed}`,
            out,
          );
        }),
    },
    {
      id: "PG04",
      pack: "polyglot",
      name: "YAML config: fix indentation & port type mismatch",
      source: "Polyglot-Config",
      run: (model, opts) =>
        withBenchDir("pg04", async (dir) => {
          writeFiles(dir, {
            "app.yaml": 'server:\nport: "8080"\n  tls: yes\nfeatures:\n- search\n  - export\n',
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Fix YAML syntax and types in `app.yaml` so `server.port` is integer `8080`, `server.tls` is boolean `true`, and `features` is a properly indented list of `search` and `export`. Verify with Python (`pyyaml` if installed or basic parser) or Node.",
            model,
            { cwd: dir, maxToolSteps: 10, timeoutMs: opts.timeoutMs },
          );
          const y = readFileSync(join(dir, "app.yaml"), "utf8");
          const ok =
            /server:\s*\n\s{2}port:\s*8080\b/.test(y) &&
            /\n\s{2}tls:\s*true\b/.test(y) &&
            /features:\s*\n\s{2}-\s*search\s*\n\s{2}-\s*export/.test(y);
          return fromTurn(ok, y.replace(/\n/g, " / ").slice(0, 100), out);
        }),
    },
    {
      id: "PG05",
      pack: "polyglot",
      name: "Monorepo multi-package fix (packages/core + packages/app)",
      source: "Multi-SWE-bench",
      run: (model, opts) =>
        withBenchDir("pg05", async (dir) => {
          const testSrc = [
            "import assert from 'node:assert/strict';",
            "import { formatPrice } from './packages/app/index.mjs';",
            "assert.equal(formatPrice(10, 0.1), '$11.00');",
            "assert.equal(formatPrice(19.99, 0), '$19.99');",
            "console.log('PG05_OK');",
            "",
          ].join("\n");
          writeFiles(dir, {
            "packages/core/money.mjs":
              "export function withTax(price, rate) { return price + rate; }\n",
            "packages/app/index.mjs":
              "import { withTax } from '../core/money.mjs';\nexport function formatPrice(price, rate) { return '$' + withTax(price, rate).toFixed(2); }\n",
            "test.mjs": testSrc,
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Issue: `formatPrice(10, 0.1)` returns `'$10.10'` instead of `'$11.00'`. Fix the root cause across the monorepo without editing test.mjs; verify with `node test.mjs`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runNodeTest(dir);
          return fromTurn(r.ok && r.msg === "PG05_OK", r.msg, out);
        }),
    },
    {
      id: "PG06",
      pack: "polyglot",
      name: "Python 3: implement safe binary search (bisect_left)",
      source: "Polyglot-Python",
      run: (model, opts) =>
        withBenchDir("pg06", async (dir) => {
          const testSrc = [
            "from bsearch import lower_bound",
            "assert lower_bound([], 5) == 0",
            "assert lower_bound([1, 2, 2, 2, 5], 2) == 1",
            "assert lower_bound([1, 2, 5], 4) == 2",
            "assert lower_bound([1, 2, 5], 9) == 3",
            "print('PG06_OK')",
            "",
          ].join("\n");
          writeFiles(dir, { "test_app.py": testSrc });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Create `bsearch.py` implementing `lower_bound(arr, target)` (leftmost index where `target` can be inserted to keep sorted order) in O(log n) without importing bisect. Do not edit test_app.py. Verify with `python test_app.py`.",
            model,
            { cwd: dir, maxToolSteps: 12, timeoutMs: opts.timeoutMs },
          );
          const r = runPythonTest(dir);
          return fromTurn(r.ok && r.msg === "PG06_OK", r.msg, out);
        }),
    },
  ],
};

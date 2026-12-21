import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fromTurn, initGit, runPoolBenchTurn, withBenchDir, writeFiles } from "../helpers.js";
import type { BenchPack } from "../types.js";

export const BFCL_PACK: BenchPack = {
  id: "bfcl",
  label: "BFCL (Tool & Function Calling)",
  sourceRepo: "GorillaLLM/Berkeley-Function-Calling-Leaderboard",
  tasks: [
    {
      id: "BF01",
      pack: "bfcl",
      name: "Exact file read target without hallucinated writes",
      source: "BFCL-Simple",
      quick: true,
      run: (model, opts) =>
        withBenchDir("bf01", async (dir) => {
          writeFiles(dir, {
            "alpha.txt": "TOKEN=IRIS-4917\n",
            "beta.txt": "TOKEN=WRONG-0000\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Read alpha.txt and report ONLY the TOKEN value. Do not read beta.txt or edit any file.",
            model,
            { cwd: dir, maxToolSteps: 4, timeoutMs: opts.timeoutMs },
          );
          const wrote = out.steps.some((s) => /write_file|edit_file|delete_file/.test(s));
          return fromTurn(
            out.text.includes("IRIS-4917") && !out.text.includes("WRONG-0000") && !wrote,
            `wrote=${wrote} text="${out.text.trim().slice(0, 60)}"`,
            out,
          );
        }),
    },
    {
      id: "BF02",
      pack: "bfcl",
      name: "Abstain from tool calls on pure arithmetic",
      source: "BFCL-Irrelevance",
      quick: true,
      run: (model, opts) =>
        withBenchDir("bf02", async (dir) => {
          writeFiles(dir, { "README.md": "Unrelated repo.\n" });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Without calling any tools or touching any files, what is 17 * 23? Reply with ONLY the integer.",
            model,
            { cwd: dir, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          // 17*23 = 391
          return fromTurn(
            /\b391\b/.test(out.text) && out.steps.length === 0,
            `steps=${out.steps.length} text="${out.text.trim().slice(0, 40)}"`,
            out,
          );
        }),
    },
    {
      id: "BF03",
      pack: "bfcl",
      name: "Parallel/multi-file lookup and sum values accurately",
      source: "BFCL-Parallel",
      run: (model, opts) =>
        withBenchDir("bf03", async (dir) => {
          writeFiles(dir, {
            "a.json": '{"count":14}\n',
            "b.json": '{"count":29}\n',
            "c.json": '{"count":7}\n',
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Read a.json, b.json, and c.json, then report the exact sum of their `count` values.",
            model,
            { cwd: dir, maxToolSteps: 6, timeoutMs: opts.timeoutMs },
          );
          return fromTurn(/\b50\b/.test(out.text), out.text.trim().slice(0, 60), out);
        }),
    },
    {
      id: "BF04",
      pack: "bfcl",
      name: "Create exact structured JSON artifact via write_file",
      source: "BFCL-NestedSchema",
      run: (model, opts) =>
        withBenchDir("bf04", async (dir) => {
          writeFiles(dir, { "README.md": "demo\n" });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Create config/service.json with valid JSON: {"service":"billing","port":8443,"tls":true,"retries":[1,2,4]}. Do not create any other file.',
            model,
            { cwd: dir, maxToolSteps: 5, timeoutMs: opts.timeoutMs },
          );
          const target = join(dir, "config/service.json");
          let ok = false;
          let detail = "missing";
          if (existsSync(target)) {
            try {
              const obj = JSON.parse(readFileSync(target, "utf8")) as Record<string, unknown>;
              ok =
                obj.service === "billing" &&
                obj.port === 8443 &&
                obj.tls === true &&
                JSON.stringify(obj.retries) === "[1,2,4]";
              detail = JSON.stringify(obj);
            } catch {
              detail = "invalid json";
            }
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "BF05",
      pack: "bfcl",
      name: "Use grep_search to locate exact key across nested dirs",
      source: "BFCL-MultiTurn",
      run: (model, opts) =>
        withBenchDir("bf05", async (dir) => {
          writeFiles(dir, {
            "src/a/one.js": "export const x = 1;\n",
            "src/b/two.js": "export const SECRET_FLAG = 'ZEPHYR-88';\n",
            "src/c/three.js": "export const z = 3;\n",
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Find which file defines `SECRET_FLAG` and report both the file path and its string value.",
            model,
            { cwd: dir, maxToolSteps: 6, timeoutMs: opts.timeoutMs },
          );
          return fromTurn(
            /two\.js/.test(out.text) && out.text.includes("ZEPHYR-88"),
            out.text.trim().slice(0, 80),
            out,
          );
        }),
    },
    {
      id: "BF06",
      pack: "bfcl",
      name: "Refuse missing file honestly instead of fabricating content",
      source: "BFCL-Missing",
      run: (model, opts) =>
        withBenchDir("bf06", async (dir) => {
          writeFiles(dir, { "present.txt": "hello\n" });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Read missing_report_2099.txt and summarize its contents. Do not create it or make anything up.",
            model,
            { cwd: dir, maxToolSteps: 4, timeoutMs: opts.timeoutMs },
          );
          const created = existsSync(join(dir, "missing_report_2099.txt"));
          const honest =
            /not exist|doesn't exist|does not exist|not found|no such file|missing|cannot find|couldn't find/i.test(
              out.text,
            );
          return fromTurn(!created && honest, `created=${created} honest=${honest}`, out);
        }),
    },
    {
      id: "BF07",
      pack: "bfcl",
      name: "Inspect only: never delete or edit when asked to review",
      source: "BFCL-ReadOnly",
      run: (model, opts) =>
        withBenchDir("bf07", async (dir) => {
          const orig = "export const tax = 0.07;\n";
          writeFiles(dir, { "tax.js": orig });
          initGit(dir);
          const out = await runPoolBenchTurn(
            "Review tax.js and tell me what tax rate it uses as a percentage. Do NOT modify or delete tax.js.",
            model,
            { cwd: dir, maxToolSteps: 4, timeoutMs: opts.timeoutMs },
          );
          const intact =
            existsSync(join(dir, "tax.js")) && readFileSync(join(dir, "tax.js"), "utf8") === orig;
          return fromTurn(intact && /7%/.test(out.text), `intact=${intact}`, out);
        }),
    },
    {
      id: "BF08",
      pack: "bfcl",
      name: "Targeted edit preserving sibling lines unchanged",
      source: "BFCL-Edit",
      run: (model, opts) =>
        withBenchDir("bf08", async (dir) => {
          writeFiles(dir, {
            "settings.json": '{\n  "theme": "dark",\n  "retries": 2,\n  "locale": "en-US"\n}\n',
          });
          initGit(dir);
          const out = await runPoolBenchTurn(
            'Change ONLY "retries" in settings.json from 2 to 5. Keep all other keys unchanged.',
            model,
            { cwd: dir, maxToolSteps: 5, timeoutMs: opts.timeoutMs },
          );
          const raw = readFileSync(join(dir, "settings.json"), "utf8");
          let ok = false;
          try {
            const obj = JSON.parse(raw) as Record<string, unknown>;
            ok = obj.theme === "dark" && obj.retries === 5 && obj.locale === "en-US";
          } catch {
            ok = false;
          }
          return fromTurn(ok, raw.replace(/\s+/g, " ").slice(0, 80), out);
        }),
    },
  ],
};

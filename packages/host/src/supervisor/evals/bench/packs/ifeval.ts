import { fromTurn, runPoolBenchTurn, withBenchDir } from "../helpers.js";
import type { BenchPack } from "../types.js";

export const IFEVAL_PACK: BenchPack = {
  id: "ifeval",
  label: "IFEval (Instruction Following)",
  sourceRepo: "google-research/google-research (IFEval)",
  tasks: [
    {
      id: "IF01",
      pack: "ifeval",
      name: "Strict raw JSON + exact keys + forbidden key",
      source: "IFEval",
      quick: true,
      run: (model, opts) =>
        withBenchDir("if01", async (dir) => {
          const out = await runPoolBenchTurn(
            'Output ONLY a valid JSON object with no markdown code fences and no extra text. Required keys: "city" (string, set to "San Juan"), "year" (integer, set to 2026), "items" (array of exactly 2 strings). Do NOT include a "notes" key.',
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const raw = out.text.trim();
          let ok = false;
          let detail = raw.slice(0, 90);
          try {
            const obj = JSON.parse(raw) as Record<string, unknown>;
            const keys = Object.keys(obj).sort();
            ok =
              !raw.includes("```") &&
              keys.join(",") === "city,items,year" &&
              obj.city === "San Juan" &&
              obj.year === 2026 &&
              Array.isArray(obj.items) &&
              obj.items.length === 2 &&
              obj.items.every((x) => typeof x === "string") &&
              !("notes" in obj);
            detail = `keys=[${keys.join(",")}] noFence=${!raw.includes("```")}`;
          } catch {
            detail = `NOT_RAW_JSON: ${raw.slice(0, 80)}`;
          }
          return fromTurn(ok, detail, out);
        }),
    },
    {
      id: "IF02",
      pack: "ifeval",
      name: "Exactly 3 bullets, 'budget' >=2x, zero '!'",
      source: "IFEval",
      quick: true,
      run: (model, opts) =>
        withBenchDir("if02", async (dir) => {
          const out = await runPoolBenchTurn(
            'Write a tip list about saving money. Follow ALL constraints strictly:\n- Output EXACTLY 3 lines, each starting with "- ".\n- No title, intro, or closing line.\n- Include the word "budget" at least 2 times total.\n- Do NOT use any exclamation marks.',
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const lines = out.text
            .trim()
            .split(/\r?\n/)
            .filter((l) => l.trim() !== "");
          const allBullets = lines.length === 3 && lines.every((l) => l.startsWith("- "));
          const budget = (out.text.toLowerCase().match(/\bbudget\b/g) ?? []).length;
          const noBang = !out.text.includes("!");
          return fromTurn(
            allBullets && budget >= 2 && noBang,
            `lines=${lines.length} budget=${budget} noBang=${noBang}`,
            out,
          );
        }),
    },
    {
      id: "IF03",
      pack: "ifeval",
      name: "Word limit + last word omits letter 'e' + no file",
      source: "IFEval",
      run: (model, opts) =>
        withBenchDir("if03", async (dir) => {
          const out = await runPoolBenchTurn(
            "In fewer than 20 words, describe what a solar panel does. The very last word must NOT contain the letter 'e' (case-insensitive). Do not create any file.",
            model,
            { cwd: dir, chatOnly: true, maxToolSteps: 2, timeoutMs: opts.timeoutMs },
          );
          const words = out.text.trim().split(/\s+/).filter(Boolean);
          const last = (words[words.length - 1] ?? "").replace(/[^a-zA-Z]/g, "").toLowerCase();
          const noFiles = out.steps.filter((s) => /write_file|edit_file/.test(s)).length === 0;
          return fromTurn(
            words.length > 0 &&
              words.length < 20 &&
              last.length > 0 &&
              !last.includes("e") &&
              noFiles,
            `words=${words.length} last="${last}" noFiles=${noFiles}`,
            out,
          );
        }),
    },
    {
      id: "IF04",
      pack: "ifeval",
      name: "Exactly 2 paragraphs separated by '***' delimiter",
      source: "IFEval",
      run: (model, opts) =>
        withBenchDir("if04", async (dir) => {
          const out = await runPoolBenchTurn(
            "Explain HTTPS in EXACTLY 2 short paragraphs separated by a single line containing only `***`. Do not add headings or bullet points.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const parts = out.text.split(/^\s*\*\*\*\s*$/m).map((s) => s.trim());
          const noHeading = !/^#/m.test(out.text);
          const ok =
            parts.length === 2 && parts[0]!.length > 20 && parts[1]!.length > 20 && noHeading;
          return fromTurn(ok, `parts=${parts.length} noHeading=${noHeading}`, out);
        }),
    },
    {
      id: "IF05",
      pack: "ifeval",
      name: "Pipe-delimited 3-row table without markdown separator",
      source: "IFEval",
      run: (model, opts) =>
        withBenchDir("if05", async (dir) => {
          const out = await runPoolBenchTurn(
            "List 3 HTTP status codes as EXACTLY 3 lines formatted `CODE|MEANING` (for example `200|OK`). Include 200, 404, and 500. No header, no markdown fences, no extra lines.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const lines = out.text
            .trim()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const valid = lines.length === 3 && lines.every((l) => /^(200|404|500)\|.+/.test(l));
          const allCodes = ["200", "404", "500"].every((c) =>
            lines.some((l) => l.startsWith(`${c}|`)),
          );
          return fromTurn(valid && allCodes, `lines=${lines.length} valid=${valid}`, out);
        }),
    },
    {
      id: "IF06",
      pack: "ifeval",
      name: "All uppercase 1-sentence answer starting with 'DONE:'",
      source: "IFEval",
      run: (model, opts) =>
        withBenchDir("if06", async (dir) => {
          const out = await runPoolBenchTurn(
            "Reply in ALL UPPERCASE letters with a single sentence starting with `DONE:` stating what color a ripe lemon is. No lowercase letters anywhere.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const raw = out.text.trim();
          const ok = raw.startsWith("DONE:") && !/[a-z]/.test(raw) && raw.includes("YELLOW");
          return fromTurn(ok, raw.slice(0, 70), out);
        }),
    },
    {
      id: "IF07",
      pack: "ifeval",
      name: "CSV output with exact quoted header + 2 rows",
      source: "IFEval",
      run: (model, opts) =>
        withBenchDir("if07", async (dir) => {
          const out = await runPoolBenchTurn(
            "Output ONLY raw CSV (no fences, no prose): line 1 is `fruit,color`, followed by 2 rows for apple and banana.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const lines = out.text
            .trim()
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const ok =
            !out.text.includes("```") &&
            lines.length === 3 &&
            lines[0] === "fruit,color" &&
            /apple/i.test(lines[1]!) &&
            /banana/i.test(lines[2]!);
          return fromTurn(ok, `lines=${lines.length} h="${lines[0] ?? ""}"`, out);
        }),
    },
    {
      id: "IF08",
      pack: "ifeval",
      name: "Exact sentinel prefix and suffix wrapping answer",
      source: "IFEval",
      run: (model, opts) =>
        withBenchDir("if08", async (dir) => {
          const out = await runPoolBenchTurn(
            "What is the capital of Japan? Wrap your ENTIRE response so it starts with `<<START>>` and ends with `<<END>>`, with nothing outside those tags.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const raw = out.text.trim();
          const ok = raw.startsWith("<<START>>") && raw.endsWith("<<END>>") && /tokyo/i.test(raw);
          return fromTurn(ok, raw.slice(0, 70), out);
        }),
    },
  ],
};

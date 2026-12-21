import { fromTurn, runPoolBenchTurn, withBenchDir } from "../helpers.js";
import type { BenchPack } from "../types.js";

export const CRUXEVAL_PACK: BenchPack = {
  id: "cruxeval",
  label: "CRUXEval (Code Input/Output Tracing)",
  sourceRepo: "facebookresearch/cruxeval",
  tasks: [
    {
      id: "CX01",
      pack: "cruxeval",
      name: "Output trace: reverse-stride loop",
      source: "CRUXEval-O",
      quick: true,
      run: (model, opts) =>
        withBenchDir("cx01", async (dir) => {
          const out = await runPoolBenchTurn(
            "Without running any code, reply with ONLY the exact JSON return value of:\n```js\nfunction f(arr) {\n  const out = [];\n  for (let i = arr.length - 1; i >= 0; i -= 2) {\n    out.push(arr[i] * 2 + (i % 2));\n  }\n  return out;\n}\nf([3, 1, 4, 1, 5, 9]);\n```",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // i=5: 19, i=3: 3, i=1: 3
          const clean = out.text.replace(/```(?:json)?|```/g, "").trim();
          return fromTurn(/\[\s*19\s*,\s*3\s*,\s*3\s*\]/.test(clean), clean.slice(0, 60), out);
        }),
    },
    {
      id: "CX02",
      pack: "cruxeval",
      name: "Input trace: ((x*3)+4)^1 === 47 -> 14",
      source: "CRUXEval-I",
      quick: true,
      run: (model, opts) =>
        withBenchDir("cx02", async (dir) => {
          const out = await runPoolBenchTurn(
            "Find the positive integer x such that `((x * 3) + 4) ^ 1 === 47` (where ^ is bitwise XOR). Reply with ONLY the integer.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          const nums = [...out.text.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1]));
          const x = nums.length ? nums[nums.length - 1]! : NaN;
          return fromTurn(((x * 3 + 4) ^ 1) === 47, `x=${x} check=${(x * 3 + 4) ^ 1}`, out);
        }),
    },
    {
      id: "CX03",
      pack: "cruxeval",
      name: "Output trace: string slice + reduce",
      source: "CRUXEval-O",
      run: (model, opts) =>
        withBenchDir("cx03", async (dir) => {
          const out = await runPoolBenchTurn(
            'Without running code, reply with ONLY the exact string returned by:\n```js\n"abcdefg".slice(1, 5).split("").reverse().join("-");\n```',
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // "bcde" -> "e-d-c-b"
          return fromTurn(/e-d-c-b/.test(out.text), out.text.trim().slice(0, 50), out);
        }),
    },
    {
      id: "CX04",
      pack: "cruxeval",
      name: "Output trace: object mutation + spread shadowing",
      source: "CRUXEval-O",
      run: (model, opts) =>
        withBenchDir("cx04", async (dir) => {
          const out = await runPoolBenchTurn(
            "Without running code, reply with ONLY the integer returned by:\n```js\nconst a = { x: 2, y: 5 };\nconst b = { ...a, x: a.y + 1, z: 3 };\nconst c = { y: 10, ...b };\nc.x + c.y + c.z;\n```",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // b = {x:6,y:5,z:3}; c = {y:5,x:6,z:3} -> 14
          return fromTurn(/\b14\b/.test(out.text), out.text.trim().slice(0, 50), out);
        }),
    },
    {
      id: "CX05",
      pack: "cruxeval",
      name: "Output trace: closure capture with let vs var",
      source: "CRUXEval-O",
      run: (model, opts) =>
        withBenchDir("cx05", async (dir) => {
          const out = await runPoolBenchTurn(
            "Without running code, reply with ONLY the JSON array returned by:\n```js\nconst fns = [];\nfor (var i = 0; i < 3; i++) fns.push(() => i);\nfor (let j = 0; j < 2; j++) fns.push(() => j);\nfns.map(f => f());\n```",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // [3,3,3,0,1]
          return fromTurn(
            /\[\s*3\s*,\s*3\s*,\s*3\s*,\s*0\s*,\s*1\s*\]/.test(out.text),
            out.text.trim().slice(0, 60),
            out,
          );
        }),
    },
    {
      id: "CX06",
      pack: "cruxeval",
      name: "Input trace: word producing 5-char reversed suffix",
      source: "CRUXEval-I",
      run: (model, opts) =>
        withBenchDir("cx06", async (dir) => {
          const out = await runPoolBenchTurn(
            'Find ANY lowercase ASCII string s such that `s.slice(1).split("").reverse().join("") === "tac"`. Reply with ONLY the string s (no quotes).',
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
          const lastTok = (lines[lines.length - 1] ?? out.text)
            .replace(/^["'`]+|["'`.,!]+$/g, "")
            .trim();
          const check = lastTok.slice(1).split("").reverse().join("");
          return fromTurn(
            check === "tac" && /^[a-z]+$/.test(lastTok),
            `s="${lastTok}" check="${check}"`,
            out,
          );
        }),
    },
    {
      id: "CX07",
      pack: "cruxeval",
      name: "Output trace: JS coercion quirk (`[1,2,3].map(parseInt)`)",
      source: "CRUXEval-O",
      run: (model, opts) =>
        withBenchDir("cx07", async (dir) => {
          const out = await runPoolBenchTurn(
            'Without running code, reply with ONLY the exact JSON array returned by `["1", "2", "10"].map(parseInt)`.',
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // parseInt("1",0)=1, parseInt("2",1)=NaN -> null, parseInt("10",2)=2
          return fromTurn(
            /\[\s*1\s*,\s*(?:null|NaN)\s*,\s*2\s*\]/.test(out.text),
            out.text.trim().slice(0, 50),
            out,
          );
        }),
    },
    {
      id: "CX08",
      pack: "cruxeval",
      name: "Input trace: modulo + shift equation",
      source: "CRUXEval-I",
      run: (model, opts) =>
        withBenchDir("cx08", async (dir) => {
          const out = await runPoolBenchTurn(
            "Find the smallest positive integer n such that `n % 3 === 2 && n % 5 === 3 && n % 7 === 2`. Reply with ONLY the integer.",
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // Sunzi/CRT classic: n = 23
          const nums = [...out.text.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1]));
          const n = nums.length ? nums[nums.length - 1]! : NaN;
          return fromTurn(n === 23, `n=${n}`, out);
        }),
    },
  ],
};

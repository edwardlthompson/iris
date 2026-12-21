import { fromTurn, runPoolBenchTurn, withBenchDir } from "../helpers.js";
import type { BenchPack } from "../types.js";

export const ZEBRALOGIC_PACK: BenchPack = {
  id: "zebralogic",
  label: "ZebraLogic (CSP Deduction)",
  sourceRepo: "WildEval/ZebraLogic",
  tasks: [
    {
      id: "ZL01",
      pack: "zebralogic",
      name: "4-seat drinks CSP puzzle (Dan, Seat 3)",
      source: "ZebraLogic",
      quick: true,
      run: (model, opts) =>
        withBenchDir("zl01", async (dir) => {
          const out = await runPoolBenchTurn(
            [
              "Solve this logic puzzle:",
              "Four friends — Ana, Ben, Cora, and Dan — sit in seats 1, 2, 3, and 4 from left to right.",
              "Each has one unique drink: tea, coffee, juice, or milk.",
              "Clues: 1. Ben sits in seat 4 and drinks coffee. 2. The tea drinker sits in seat 1. 3. Cora sits immediately to the right of Ana. 4. Cora drinks juice. 5. Dan sits next to Ben.",
              "Who drinks milk and in which seat? Answer with the exact phrase: ANSWER: <Name>, Seat <Number>.",
            ].join("\n"),
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // 1=Ana(tea), 2=Cora(juice), 3=Dan(milk), 4=Ben(coffee)
          return fromTurn(
            /ANSWER:\s*Dan\s*,\s*Seat\s*3\b/i.test(out.text),
            out.text.trim().slice(-80),
            out,
          );
        }),
    },
    {
      id: "ZL02",
      pack: "zebralogic",
      name: "3-house color & pet CSP (Green = dog)",
      source: "ZebraLogic",
      quick: true,
      run: (model, opts) =>
        withBenchDir("zl02", async (dir) => {
          const out = await runPoolBenchTurn(
            [
              "Solve this logic puzzle:",
              "Three houses sit in a row: 1 (left), 2 (middle), 3 (right). Colors: red, blue, green. Pets: cat, dog, fish.",
              "Clues: 1. House 1 is red. 2. The cat lives in the blue house. 3. The fish lives in house 1. 4. The blue house is NOT house 3.",
              "Which color house holds the dog? Reply with ONLY: ANSWER: <color>, House <number>.",
            ].join("\n"),
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // 1=red(fish), 2=blue(cat), 3=green(dog)
          return fromTurn(
            /ANSWER:\s*green\s*,\s*House\s*3\b/i.test(out.text),
            out.text.trim().slice(-80),
            out,
          );
        }),
    },
    {
      id: "ZL03",
      pack: "zebralogic",
      name: "4-speaker schedule ordering (Maya = 3rd)",
      source: "ZebraLogic",
      run: (model, opts) =>
        withBenchDir("zl03", async (dir) => {
          const out = await runPoolBenchTurn(
            [
              "Four speakers — Eli, Kai, Maya, and Nora — present in slots 1, 2, 3, and 4.",
              "Clues: 1. Eli speaks before Kai. 2. Nora speaks in slot 1. 3. Maya speaks immediately before Kai. 4. Eli is NOT in slot 4.",
              "Who speaks in slot 3? Reply with the exact phrase: ANSWER: <Name>.",
            ].join("\n"),
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // 1=Nora, 2=Eli, 3=Maya, 4=Kai
          return fromTurn(/ANSWER:\s*Maya\b/i.test(out.text), out.text.trim().slice(-80), out);
        }),
    },
    {
      id: "ZL04",
      pack: "zebralogic",
      name: "All-mislabeled boxes classic deduction",
      source: "ZebraLogic",
      run: (model, opts) =>
        withBenchDir("zl04", async (dir) => {
          const out = await runPoolBenchTurn(
            [
              "Three boxes are labeled APPLES, ORANGES, and MIXED. EVERY label is guaranteed WRONG.",
              "You draw one fruit from the box labeled MIXED and it is an apple.",
              "What is actually inside the box labeled ORANGES? Reply with ONLY the exact phrase: ANSWER: <apples|oranges|mixed>.",
            ].join("\n"),
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // MIXED has apples; ORANGES can't have oranges or apples -> must be mixed; APPLES has oranges.
          return fromTurn(/ANSWER:\s*mixed\b/i.test(out.text), out.text.trim().slice(-80), out);
        }),
    },
    {
      id: "ZL05",
      pack: "zebralogic",
      name: "Task DAG critical path duration (13 days)",
      source: "ZebraLogic",
      run: (model, opts) =>
        withBenchDir("zl05", async (dir) => {
          const out = await runPoolBenchTurn(
            [
              "Tasks run in parallel when dependencies allow:",
              "- A takes 3 days (no dependencies)",
              "- B takes 6 days (no dependencies)",
              "- C takes 4 days (depends on A)",
              "- D takes 5 days (depends on B)",
              "- E takes 2 days (depends on C and D)",
              "What is the MINIMUM total number of days to finish E? Reply with ONLY the integer.",
            ].join("\n"),
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // max(3+4, 6+5) + 2 = 11 + 2 = 13! (Good thing we checked math!)
          return fromTurn(/\b13\b/.test(out.text), out.text.trim().slice(-60), out);
        }),
    },
    {
      id: "ZL06",
      pack: "zebralogic",
      name: "Knights and knaves truth-teller deduction",
      source: "ZebraLogic",
      run: (model, opts) =>
        withBenchDir("zl06", async (dir) => {
          const out = await runPoolBenchTurn(
            [
              "On an island, Knights always tell the truth and Knaves always lie.",
              "A says: 'At least one of us (A or B) is a Knave.'",
              "What are A and B? Reply with ONLY: ANSWER: A=<Knight|Knave>, B=<Knight|Knave>.",
            ].join("\n"),
            model,
            {
              cwd: dir,
              chatOnly: true,
              noTools: true,
              maxToolSteps: 2,
              timeoutMs: opts.timeoutMs,
            },
          );
          // If A is Knave, statement is true (contradiction). So A is Knight -> B must be Knave.
          return fromTurn(
            /ANSWER:\s*A\s*=\s*Knight\s*,\s*B\s*=\s*Knave\b/i.test(out.text),
            out.text.trim().slice(-80),
            out,
          );
        }),
    },
  ],
};

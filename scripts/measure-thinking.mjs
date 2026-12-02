#!/usr/bin/env node
/**
 * Measures how much of the weekly Claude usage goes to thinking, so the default effort is decided with
 * numbers (Sprint 27, row 29).
 *
 * A dry run is the default: it prints the planned runs and calls no model. A real measurement spends the
 * owner's weekly usage, so it runs only with --run, after the owner says so, with the two weekly readings
 * (whole percents, from the usage chip before and after).
 *
 * The CLI does not report thinking tokens on their own. The thinking estimate is the output-token difference
 * between the default effort and a lower one over the same prompts, so the result states its uncertainty.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const RUN_TIMEOUT_MS = 300_000;

/** Twenty fixed coding tasks, each answerable in text with no tool use. */
export const PROMPTS = [
  "Write a TypeScript function that merges two sorted number arrays in linear time, with a unit test.",
  "Explain the bug in `function avg(xs) { return xs.reduce((a, b) => a + b) / xs.length; }` for an empty array, and fix it.",
  "Write a debounce function in JavaScript that supports leading and trailing calls.",
  "Design a JSON schema for a todo item with due dates, tags and recurrence, and show one example.",
  "Write a SQL query that returns the second highest salary in each department, handling ties.",
  "Implement an LRU cache class in Python with O(1) get and put.",
  "Explain the difference between a mutex and a semaphore, with a short Go example.",
  "Write a regular expression that matches ISO dates (YYYY-MM-DD) with valid month and day ranges, and list its limits.",
  "Write an iterative depth-first search in JavaScript that detects a cycle in a directed graph.",
  "Write a bash one-liner that lists the ten largest files under a directory, recursively.",
  "Convert a callback-style Node function readConfig(path, cb) into a promise-based version with error handling.",
  "Write a Rust function that parses key=value lines into a HashMap, ignoring lines that start with #.",
  "Explain how keys make a React list stable, with one bad and one good example.",
  "Write a multi-stage Dockerfile for a Node 20 app that runs as a non-root user.",
  "Write a TypeScript retry helper with exponential backoff and jitter, and explain the policy.",
  "Write a function that checks a Luhn checksum for card numbers without storing them, with tests.",
  "Explain the N+1 query problem and show a SQL-only example of how to avoid it.",
  "Write a Java method that returns the longest palindromic substring, using the quadratic approach.",
  "Give the git commands that move the last three commits from main to a new branch, reset main, and push the branch.",
  "Write a CSS grid layout for a dashboard with a header, a sidebar and two cards that become one column under 600px.",
];

function runArgs(prompt, effort) {
  return [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    "plan",
    ...(effort ? ["--effort", effort] : []),
  ];
}

/** The runs for each prompt: the default effort first, then one lower effort. Calls nothing. */
export function planRuns({ lower = "medium", prompts = PROMPTS } = {}) {
  if (!EFFORTS.includes(lower)) throw new Error(`the lower effort must be one of ${EFFORTS.join(", ")}`);
  return prompts.flatMap((prompt, index) => [
    { index, effort: null, args: runArgs(prompt, null) },
    { index, effort: lower, args: runArgs(prompt, lower) },
  ]);
}

/** The output tokens in a stream-json run's result event, or null when the run has none. */
export function outputTokensOf(lines) {
  let found = null;
  for (const line of lines) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event?.type === "result" && typeof event.usage?.output_tokens === "number") {
      found = event.usage.output_tokens;
    }
  }
  return found;
}

/** The owner's bands: under 3 points keeps thinking on, 3 to 5 asks the owner, 5 or more lowers the default. */
export function decide(weeklyShare, weeklyUsed) {
  if (!(weeklyUsed > 0)) return "inconclusive";
  if (weeklyShare < 3) return "keep";
  if (weeklyShare < 5) return "ask";
  return "lower";
}

/**
 * Thinking is the output the default effort spends beyond the lower effort, over the same prompts. Its share of
 * all output in the runs is applied to the weekly usage those runs used.
 */
export function estimate({ outDefault, outLower, weeklyBefore, weeklyAfter }) {
  if (outDefault.length !== outLower.length) {
    throw new Error("each prompt needs one default run and one lower run");
  }
  if (weeklyAfter < weeklyBefore) {
    throw new Error("the weekly reading went down, so the window rolled over: read it again");
  }
  const thinkingTokens = outDefault.reduce((sum, d, i) => sum + Math.max(0, d - outLower[i]), 0);
  const totalOutput = [...outDefault, ...outLower].reduce((sum, n) => sum + n, 0);
  const thinkingShare = totalOutput > 0 ? thinkingTokens / totalOutput : 0;
  const weeklyUsed = weeklyAfter - weeklyBefore;
  const weeklyShare = thinkingShare * weeklyUsed;
  return {
    thinkingTokens,
    totalOutput,
    thinkingShare,
    weeklyUsed,
    weeklyShare,
    decision: decide(weeklyShare, weeklyUsed),
  };
}

const BAND_TEXT = {
  keep: "Keep thinking on as the default.",
  ask: "Between 3 and 5 points: the owner decides.",
  lower: "5 points or more: lower the default effort for Iris runs, and say so in Settings.",
  inconclusive: "The weekly reading did not move. Measure again with a longer window.",
};

function parseArgs(argv) {
  const opts = {
    run: false,
    lower: "medium",
    cli: process.env.CLAUDE_BIN || "claude",
    out: null,
    weeklyBefore: NaN,
    weeklyAfter: NaN,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--run") opts.run = true;
    else if (arg === "--lower") opts.lower = argv[++i];
    else if (arg === "--cli") opts.cli = argv[++i];
    else if (arg === "--out") opts.out = argv[++i];
    else if (arg === "--weekly-before") opts.weeklyBefore = Number(argv[++i]);
    else if (arg === "--weekly-after") opts.weeklyAfter = Number(argv[++i]);
    else throw new Error(`unknown option ${arg}`);
  }
  return opts;
}

async function runOnce(cli, args, cwd) {
  const { stdout } = await execFileAsync(cli, args, {
    cwd,
    timeout: RUN_TIMEOUT_MS,
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
  return outputTokensOf(stdout.split("\n"));
}

async function main(argv) {
  const opts = parseArgs(argv);
  const runs = planRuns({ lower: opts.lower });
  if (!opts.run) {
    console.log(
      `Dry run: ${PROMPTS.length} prompts, ${runs.length} headless runs (the default effort, then --effort ${opts.lower}). No model is called.`,
    );
    console.log("To measure, after the owner says so: --run --weekly-before <n> --weekly-after <m>");
    return 0;
  }
  if (!Number.isFinite(opts.weeklyBefore) || !Number.isFinite(opts.weeklyAfter)) {
    throw new Error("--run needs --weekly-before and --weekly-after, as whole percents");
  }

  // A scratch folder and plan mode: a prompt cannot edit the repo.
  const cwd = mkdtempSync(join(tmpdir(), "iris-thinking-"));
  const outputs = [];
  for (const run of runs) {
    const tokens = await runOnce(opts.cli, run.args, cwd);
    if (tokens === null) {
      throw new Error(
        `run ${run.index + 1} (${run.effort ?? "default"}) gave no result event; stopped there`,
      );
    }
    outputs.push({ index: run.index, effort: run.effort, outputTokens: tokens });
    console.log(`${run.index + 1}/${PROMPTS.length} ${run.effort ?? "default"}: ${tokens} output tokens`);
  }

  const byIndex = (a, b) => a.index - b.index;
  const outDefault = outputs.filter((o) => o.effort === null).sort(byIndex).map((o) => o.outputTokens);
  const outLower = outputs.filter((o) => o.effort !== null).sort(byIndex).map((o) => o.outputTokens);
  const result = estimate({
    outDefault,
    outLower,
    weeklyBefore: opts.weeklyBefore,
    weeklyAfter: opts.weeklyAfter,
  });
  const out = opts.out ?? join(cwd, "thinking-measurement.json");
  writeFileSync(out, JSON.stringify({ lower: opts.lower, runs: outputs, ...result }, null, 2));

  console.log(
    `Thinking estimate: ${result.thinkingTokens} of ${result.totalOutput} output tokens (${(result.thinkingShare * 100).toFixed(1)}%).`,
  );
  console.log(
    `Weekly used: ${result.weeklyUsed} points. Thinking's share of it: about ${result.weeklyShare.toFixed(2)} points.`,
  );
  console.log("Whole-percent readings are coarse: each one can be off by up to a point.");
  console.log(`Decision: ${BAND_TEXT[result.decision]}`);
  console.log(`Result written to ${out}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err.message);
      process.exitCode = 1;
    },
  );
}

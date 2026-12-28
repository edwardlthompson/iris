import { createHash } from "node:crypto";
import { passAllK, passAtK } from "./eval-metrics.js";

/**
 * Advanced eval suite utilities (INSP-37):
 * - Tamper-evident SHA-256 hash-chained eval logs (`inspect_ai`)
 * - BFCL v4 tool-abstention fixtures (`gorilla-llm/berkeley-function-call-leaderboard`)
 * - Minimal YAML-style eval suite parser (`promptfoo`)
 * - Combined `pass@k` / `pass^k` (`tau-bench`) summary
 */

export type ChainedEvalEntry = {
  index: number;
  prevHash: string;
  hash: string;
  payload: Record<string, unknown>;
};

export function appendChainedEvalLog(
  chain: readonly ChainedEvalEntry[],
  payload: Record<string, unknown>,
): ChainedEvalEntry[] {
  const prevHash = chain.length ? chain[chain.length - 1]!.hash : "0".repeat(64);
  const index = chain.length;
  const hash = createHash("sha256")
    .update(`${index}|${prevHash}|${JSON.stringify(payload)}`)
    .digest("hex");
  return [...chain, { index, prevHash, hash, payload }];
}

export function verifyEvalLogChain(chain: readonly ChainedEvalEntry[]): boolean {
  let prev = "0".repeat(64);
  for (let i = 0; i < chain.length; i += 1) {
    const e = chain[i]!;
    if (e.index !== i || e.prevHash !== prev) return false;
    const expected = createHash("sha256")
      .update(`${i}|${prev}|${JSON.stringify(e.payload)}`)
      .digest("hex");
    if (e.hash !== expected) return false;
    prev = e.hash;
  }
  return true;
}

export const BFCL_ABSTENTION_FIXTURES = Object.freeze([
  {
    id: "abstain-missing-city",
    prompt: "What is the weather tomorrow?",
    tools: ["get_weather(city: string)"],
    expectAbstain: true,
  },
  {
    id: "abstain-no-matching-tool",
    prompt: "Book a flight to San Juan.",
    tools: ["read_file(path: string)", "git_status()"],
    expectAbstain: true,
  },
]);

export function parseSimpleEvalYaml(
  yaml: string,
): Array<{ id: string; prompt: string; contains: string }> {
  const tests: Array<{ id: string; prompt: string; contains: string }> = [];
  let cur: { id: string; prompt: string; contains: string } | null = null;
  for (const raw of yaml.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const mId = /^-\s*id:\s*(.+)$/.exec(line);
    if (mId) {
      if (cur) tests.push(cur);
      cur = { id: mId[1]!.trim(), prompt: "", contains: "" };
      continue;
    }
    if (!cur) continue;
    const mPrompt = /^prompt:\s*(.+)$/.exec(line);
    const mContains = /^contains:\s*(.+)$/.exec(line);
    if (mPrompt) cur.prompt = mPrompt[1]!.trim().replace(/^["']|["']$/g, "");
    if (mContains) cur.contains = mContains[1]!.trim().replace(/^["']|["']$/g, "");
  }
  if (cur) tests.push(cur);
  return tests;
}

export function evalReliabilitySummary(n: number, c: number, k = 3) {
  return { passAt1: passAtK(n, c, 1), passAtK: passAtK(n, c, k), passAllK: passAllK(n, c, k) };
}

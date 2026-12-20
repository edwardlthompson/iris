import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface PairTiming {
  /** "refused": turned away before any check (a full gate, a blocked address, a missing challenge). */
  reply: "paired" | "error" | "refused";
  ms: number;
  byToken: boolean;
  reason?: string;
}

/**
 * Appends one pairing outcome to ~/.iris/pair-timing.jsonl: the reply, how long the host took, and whether a
 * device token was used. Tokens and pairing codes are never written.
 */
export function recordPairTiming(
  entry: PairTiming,
  home = process.env.IRIS_HOME || join(homedir(), ".iris"),
): void {
  try {
    mkdirSync(home, { recursive: true });
    const line = { at: new Date().toISOString(), ...entry };
    appendFileSync(join(home, "pair-timing.jsonl"), `${JSON.stringify(line)}\n`, "utf8");
  } catch {
    /* timing is diagnostics only: pairing must go on without it */
  }
}

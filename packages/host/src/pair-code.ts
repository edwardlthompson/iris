import { randomInt } from "node:crypto";

/** How long an unused pairing code stays valid. */
export const PAIR_CODE_TTL_MS = 10 * 60_000;

export interface PairCode {
  value: string;
  expiresAt: number;
}

/** "ok" for the live code. Otherwise, why a presented code is not accepted. */
export type PairCodeCheck = "ok" | "wrong" | "expired" | "used" | "replaced";

export interface PairCodeStore {
  /** The live code. Once its window has passed, a new code replaces it. */
  current(): PairCode;
  /** Whether a presented code is the live one, and if not, why. */
  check(presented: string): PairCodeCheck;
  /** Spends the live code: true when it matched. A new code replaces it at once. */
  spend(presented: string): boolean;
  /** Replaces the live code now, for example when the owner asks for a new one. */
  refresh(): PairCode;
}

export interface PairCodeOptions {
  ttlMs?: number;
  now?: () => number;
  /** Returns the next six-digit code. */
  random?: () => string;
  /** Called with each new code, so the copy the phone page reads stays in step. */
  onChange?: (code: PairCode) => void;
}

type Replaced = { value: string; reason: "expired" | "used" | "replaced" };

function sixDigits(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * The six-digit code a new phone gives to pair. A code lasts PAIR_CODE_TTL_MS. The first phone to use it spends it, and a
 * new code replaces it. The code before is remembered, so a phone that uses it is told why, not just that it is wrong.
 */
export function createPairCodeStore(opts: PairCodeOptions = {}): PairCodeStore {
  const ttlMs = opts.ttlMs ?? PAIR_CODE_TTL_MS;
  const now = opts.now ?? Date.now;
  const random = opts.random ?? sixDigits;
  let live: PairCode | null = null;
  let replaced: Replaced | null = null;

  function mint(reason: Replaced["reason"]): PairCode {
    if (live) replaced = { value: live.value, reason };
    live = { value: random(), expiresAt: now() + ttlMs };
    opts.onChange?.(live);
    return live;
  }

  function current(): PairCode {
    if (live && now() < live.expiresAt) return live;
    return mint(live ? "expired" : "replaced");
  }

  function check(presented: string): PairCodeCheck {
    const code = current();
    if (presented === code.value) return "ok";
    if (replaced && presented === replaced.value) return replaced.reason;
    return "wrong";
  }

  return {
    current,
    check,
    spend(presented) {
      if (check(presented) !== "ok") return false;
      mint("used");
      return true;
    },
    refresh: () => mint("replaced"),
  };
}

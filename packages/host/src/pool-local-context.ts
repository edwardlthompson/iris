/**
 * How much conversation a local Ollama model can hold.
 *
 * The limits in pool-runtime were written for cloud models with windows of 128K tokens and more: 140,000 characters
 * of earlier chat and a summary only after 320,000 characters. A local model runs with a window of 32K tokens. At
 * those limits a turn on Qwen 3.5 27B sent a prompt of 32,000 tokens or more on nearly every request: replies were cut
 * off by the full window, and the server re-read the whole prompt from scratch on one request in three.
 */

import { LOCAL_CHARS_PER_TOKEN, probeOllamaModelMeta } from "./local-hardware-budget.js";

/** Fallback context window when neither env, `/api/ps`, nor `/api/show` reports one. */
export const DEFAULT_OLLAMA_WINDOW_TOKENS = 16_384;

/** Conservative chars/token for code, JSON, and diffs (shared with dynamic budgeter). */
const CHARS_PER_TOKEN = LOCAL_CHARS_PER_TOKEN;
/** Compact local tool definitions reserve (6–8 core tools + headroom). */
const TOOLS_RESERVE_TOKENS = 2_200;
/** Room for the reply and optional reasoning tokens. */
const OUTPUT_RESERVE_TOKENS = 2_560;

export type LocalContextBudget = {
  windowTokens: number;
  /** The most characters of earlier turns carried into a new turn. */
  historyChars: number;
  /** When the conversation passes this size, old tool output is cut down. */
  compactChars: number;
  /** How small that cut leaves it. Well below the trigger, so the next steps only add to the end of the prompt. */
  targetChars: number;
  /** Messages kept whole when the conversation has to be summarized. */
  keepTail: number;
};

export function localContextBudget(windowTokens: number): LocalContextBudget {
  const usable =
    Math.max(0, windowTokens - TOOLS_RESERVE_TOKENS - OUTPUT_RESERVE_TOKENS) * CHARS_PER_TOKEN;
  const compactChars = Math.max(8_000, Math.floor(usable * 0.8));
  return {
    windowTokens,
    historyChars: Math.max(2_000, Math.floor(usable * 0.2)),
    compactChars,
    targetChars: Math.floor(compactChars * 0.5),
    keepTail: 8,
  };
}

const seen = new Map<string, number>();

/** Forget the windows seen so far. Used by tests. */
export function forgetOllamaWindows(): void {
  seen.clear();
}

/**
 * The context window the model runs with. `IRIS_OLLAMA_CTX` sets it by hand. Otherwise Ollama's own answer: `/api/ps`
 * lists the loaded models with the window each was loaded with. A model that is not loaded yet keeps the last window
 * seen for it, then the 32K default. Never throws: a server that does not answer is the turn's own problem.
 */
export async function ollamaWindowTokens(base: string, model: string): Promise<number> {
  const forced = Number(process.env.IRIS_OLLAMA_CTX);
  if (Number.isFinite(forced) && forced >= 2_048) return Math.floor(forced);
  try {
    const meta = await probeOllamaModelMeta(base, model);
    if (meta.loadedContextLength && meta.loadedContextLength >= 2_048) {
      seen.set(model, meta.loadedContextLength);
      return meta.loadedContextLength;
    }
    if (meta.nativeContextLength && meta.nativeContextLength >= 2_048) {
      const capped = Math.min(meta.nativeContextLength, 32_768);
      seen.set(model, capped);
      return capped;
    }
  } catch {
    /* use what is known */
  }
  return seen.get(model) ?? DEFAULT_OLLAMA_WINDOW_TOKENS;
}

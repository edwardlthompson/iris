/**
 * How much conversation a local Ollama model can hold.
 *
 * The limits in pool-runtime were written for cloud models with windows of 128K tokens and more: 140,000 characters
 * of earlier chat and a summary only after 320,000 characters. A local model runs with a window of 32K tokens. At
 * those limits a turn on Qwen 3.5 27B sent a prompt of 32,000 tokens or more on nearly every request: replies were cut
 * off by the full window, and the server re-read the whole prompt from scratch on one request in three.
 */

/** What Ollama gives a model when nothing says otherwise. This machine runs Qwen 3.5 27B with 32,768. */
export const DEFAULT_OLLAMA_WINDOW_TOKENS = 32_768;

/** A rough size of text in tokens: about three characters, which holds for code and for chat. */
const CHARS_PER_TOKEN = 3;
/** The 36 tool definitions go out with every request: about 4,900 tokens, rounded up. */
const TOOLS_RESERVE_TOKENS = 5_500;
/** Room for the reply and for the model's own reasoning, which also counts against the window. */
const OUTPUT_RESERVE_TOKENS = 4_096;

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
    const res = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(1_500) });
    if (res.ok) {
      const body = (await res.json()) as {
        models?: Array<{ name?: string; model?: string; context_length?: number }>;
      };
      const hit = body.models?.find((m) => m.name === model || m.model === model);
      if (hit && typeof hit.context_length === "number" && hit.context_length >= 2_048) {
        seen.set(model, hit.context_length);
        return hit.context_length;
      }
    }
  } catch {
    /* use what is known */
  }
  return seen.get(model) ?? DEFAULT_OLLAMA_WINDOW_TOKENS;
}

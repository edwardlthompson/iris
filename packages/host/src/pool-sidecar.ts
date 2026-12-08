import { postPoolStream } from "./pool-stream.js";

export type SidecarModel = { id: string; tier?: string | undefined; ready?: boolean | undefined };

const FAST_RE = /(?:flash|lite|mini|35b|nano|haiku|small)/i;

/** Pick the fastest/cheapest ready model in the pool for compaction & discovery sidecar tasks. */
export function pickSidecarModel(models: SidecarModel[], excludeModel?: string): string | null {
  const ready = models.filter((m) => m.ready !== false && m.id && m.id !== excludeModel);
  const fast =
    ready.find((m) => m.tier === "savings" && FAST_RE.test(m.id)) ||
    ready.find((m) => FAST_RE.test(m.id)) ||
    ready.find((m) => m.tier === "savings");
  return fast ? fast.id.replace(/^pool:/, "") : null;
}

/** Summarize oversized context using a fast sidecar model, returning null on failure/unavailable. */
export async function summarizeWithSidecar(opts: {
  base: string;
  key: string;
  models: SidecarModel[];
  text: string;
  excludeModel?: string;
}): Promise<string | null> {
  const sidecar = pickSidecarModel(opts.models, opts.excludeModel);
  if (!sidecar || !opts.text.trim()) return null;
  try {
    const res = await postPoolStream({
      base: opts.base,
      key: opts.key,
      model: sidecar,
      tools: false,
      reasoningEffort: "low",
      messages: [
        {
          role: "system",
          content:
            "Summarize the coding session context concisely: list files edited, files read, exact symbol names, errors seen, and remaining steps. Under 250 words.",
        },
        { role: "user", content: opts.text.slice(0, 24_000) },
      ],
    });
    return res.ok && res.content.trim() ? res.content.trim() : null;
  } catch {
    return null;
  }
}

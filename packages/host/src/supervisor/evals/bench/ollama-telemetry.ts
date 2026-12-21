import { resolveDynamicLocalBudget } from "../../../local-hardware-budget.js";
import { ollamaBaseUrl, parseModelRef } from "../../../local-model-ref.js";
import { discoverLocalModels, postOllamaChatStream } from "../../../ollama-native.js";

export interface OllamaTelemetryResult {
  model: string;
  numCtx: number;
  vramFreeMb: number | null;
  vramTotalMb: number | null;
  loadedVramMb: number | null;
  firstRunMs: number;
  firstTtftMs: number;
  warmRunMs: number;
  warmTtftMs: number;
  warmTokPerSec: number;
  outputTokens: number;
  ok: boolean;
}

/** Measures warm vs second-call Ollama TTFT, tok/s, VRAM usage, and context budget stability. */
export async function runOllamaTelemetryProbe(
  modelOverride?: string,
): Promise<OllamaTelemetryResult> {
  const model = modelOverride ?? (await discoverLocalModels())[0];
  if (!model) throw new Error("No local Ollama model discovered");
  const ref = parseModelRef(model);
  const base = ollamaBaseUrl();
  const { budget, meta, hw } = await resolveDynamicLocalBudget(base, ref.rawModel);

  const probe = async () => {
    const t0 = Date.now();
    let ttft = 0;
    const res = await postOllamaChatStream({
      base,
      model: ref.rawModel,
      messages: [
        { role: "system", content: "Reply concisely." },
        { role: "user", content: "Count from 1 to 20 separated by commas." },
      ],
      budget,
      think: false,
      onDelta: () => {
        if (!ttft) ttft = Date.now() - t0;
      },
    });
    const totalMs = Date.now() - t0;
    return { res, totalMs, ttft: ttft || totalMs };
  };

  const r1 = await probe();
  const r2 = await probe();
  let loadedVramMb: number | null = meta.loadedVramBytes
    ? Math.round(meta.loadedVramBytes / (1024 * 1024))
    : null;
  if (loadedVramMb === null) {
    try {
      const ps = (await (
        await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(4_000) })
      ).json()) as {
        models?: Array<{ name?: string; model?: string; size_vram?: number }>;
      };
      const match = (ps.models ?? []).find(
        (m) =>
          m.name === ref.rawModel ||
          m.model === ref.rawModel ||
          (m.name ?? "").startsWith(ref.rawModel),
      );
      if (match?.size_vram) loadedVramMb = Math.round(match.size_vram / (1024 * 1024));
    } catch {
      /* ignore */
    }
  }
  const genSec = Math.max(0.05, (r2.totalMs - r2.ttft) / 1000);
  return {
    model: ref.canonical,
    numCtx: budget.numCtx,
    vramFreeMb: hw.gpu?.vramFreeMb ?? null,
    vramTotalMb: hw.gpu?.vramTotalMb ?? null,
    loadedVramMb,
    firstRunMs: r1.totalMs,
    firstTtftMs: r1.ttft,
    warmRunMs: r2.totalMs,
    warmTtftMs: r2.ttft,
    warmTokPerSec: Math.round((r2.res.outputTokens / genSec) * 10) / 10,
    outputTokens: r2.res.outputTokens,
    ok: r1.res.ok && r2.res.ok && r2.res.content.includes("20"),
  };
}

import type { EngineHealth, ImageCategory, PresetId } from "@iris/protocol";

/** Rules only, like classifyPromptCategory for text. First match wins. */
const RULES: Array<[ImageCategory, RegExp]> = [
  ["logo-vector", /\b(logo|vector|icon set|emblem|monogram|flat design|svg)\b/i],
  ["text-in-image", /\b(says|reads|text|typography|lettering|caption|slogan)\b/i],
  [
    "product-architecture",
    /\b(product (shot|photo)|packshot|studio shot|architectur\w*|interior|floor plan|mockup)\b/i,
  ],
  ["concept-art", /\b(concept art|matte painting|environment design|character design|key art)\b/i],
  ["photo", /\b(photo|photograph\w*|35mm|dslr|bokeh|candid|photorealistic|realistic)\b/i],
  ["illustration", /\b(illustration|watercolou?r|cartoon|anime|sketch|comic|painting|drawing)\b/i],
];

export function classifyImagePrompt(prompt: string): ImageCategory {
  return RULES.find(([, re]) => re.test(prompt))?.[0] ?? "other";
}

export type AutoCandidate = {
  id: string;
  health: EngineHealth;
  quotaOk: boolean;
  /** False when the local hardware prober says the engine's model will not fit. */
  fitsHardware: boolean;
  priceUsd: number | null;
};

export type AutoSummary = {
  engineId: string;
  category: ImageCategory;
  n: number;
  seconds: number;
  costUsd: number;
  quality: number | null;
};

export type AutoPick = { id: string; measured: boolean; why: string; score: number };
export type AutoResult = {
  order: AutoPick[];
  skipped: Array<{ id: string; reason: string }>;
};

// Weights for quality, speed and cost. Local engines cost nothing per image, so Savings leans local.
const WEIGHTS: Record<PresetId, { q: number; t: number; c: number }> = {
  savings: { q: 0.2, t: 0.1, c: 0.7 },
  balanced: { q: 0.45, t: 0.25, c: 0.3 },
  performance: { q: 0.65, t: 0.3, c: 0.05 },
  max: { q: 1, t: 0, c: 0 },
};

const rel = (v: number, max: number): number => (max > 0 ? v / max : 0);

export function rankImageEngines(input: {
  category: ImageCategory;
  preset: PresetId;
  candidates: AutoCandidate[];
  summaries: AutoSummary[];
}): AutoResult {
  const skipped: AutoResult["skipped"] = [];
  const live: AutoCandidate[] = [];
  for (const c of input.candidates) {
    if (c.health === "down") skipped.push({ id: c.id, reason: "engine is down" });
    else if (!c.quotaOk) skipped.push({ id: c.id, reason: "out of quota or over its spend cap" });
    else if (!c.fitsHardware)
      skipped.push({ id: c.id, reason: "does not fit this computer's hardware" });
    else live.push(c);
  }
  const rowFor = (id: string): AutoSummary | undefined =>
    input.summaries.find((s) => s.engineId === id && s.category === input.category);
  const measured = live.filter((c) => rowFor(c.id));
  const maxT = Math.max(0, ...measured.map((c) => rowFor(c.id)!.seconds));
  const maxC = Math.max(0, ...measured.map((c) => rowFor(c.id)!.costUsd));
  const w = WEIGHTS[input.preset];
  const picks: AutoPick[] = measured.map((c) => {
    const r = rowFor(c.id)!;
    // An engine nobody has judged yet counts as middling quality, not as the worst.
    const q = r.quality ?? 0.5;
    const score = w.q * q - w.t * rel(r.seconds, maxT) - w.c * rel(r.costUsd, maxC);
    const cost = r.costUsd === 0 ? "free" : `$${r.costUsd.toFixed(2)} an image`;
    return {
      id: c.id,
      measured: true,
      score,
      why: `${c.id}: best measured fit for ${input.category} (${r.seconds.toFixed(0)}s, ${cost}).`,
    };
  });
  picks.sort((a, b) => b.score - a.score);
  const rest: AutoPick[] = live
    .filter((c) => !rowFor(c.id))
    .map((c) => ({
      id: c.id,
      measured: false,
      score: Number.NEGATIVE_INFINITY,
      why: `${c.id}: not measured yet for ${input.category}.`,
    }));
  return { order: [...picks, ...rest], skipped };
}

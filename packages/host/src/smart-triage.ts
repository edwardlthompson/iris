import { classifyPromptForAA, type AaRoutingCategory } from "./benchmark-ladder.js";

export type TriageTier = "savings" | "balanced" | "performance" | "max";

export type SmartTriageResult = {
  category: AaRoutingCategory;
  tier: TriageTier;
  rewrittenPrompt: string;
  reason: string;
  usedLlm: boolean;
  triageModel?: string;
};

const VALID_CATEGORIES = new Set<AaRoutingCategory>([
  "aa_coding_agent",
  "aa_terminal_bench",
  "aa_frontiercode",
  "aa_reasoning",
  "aa_math",
  "aa_knowledge",
  "aa_agentic",
  "design",
]);

const VALID_TIERS = new Set<TriageTier>(["savings", "balanced", "performance", "max"]);

const TRIAGE_SYSTEM_PROMPT = `You are Iris's Step-1 Prompt Triage & Rewriter.
Given a user prompt (and optional recent chat context), return ONLY valid JSON with:
{
  "category": one of ["aa_coding_agent","aa_terminal_bench","aa_frontiercode","aa_reasoning","aa_math","aa_knowledge","aa_agentic","design"],
  "tier": one of ["savings","balanced","performance","max"],
  "rewrittenPrompt": "A concise, crystal-clear rewrite of the user's request preserving exact intent, imperative tone (NEVER turn an action command like 'Commit, push, and release' into a 'How do I...' question), file paths, and constraints (do NOT answer the prompt; only clarify/tighten it for the coding agent)",
  "reason": "One short sentence explaining the category and tier choice"
}
Tier guidance (be cost-conscious — NEVER over-spend on routine work):
- savings: simple Q&A, quick single-line edit, status check, git commit/push/tag, formatting, lockfile sync
- balanced: standard feature, bug fix, test update, UI tweak, release preparation, CI/lint fixes, running checklists/workflows (even if unattended)
- performance: multi-file refactor, tricky cross-module debugging, non-trivial new subsystem
- max: ONLY for genuinely hard novel system architecture, deep mathematical proofs, critical cryptography/security design, or when the user explicitly asks for max/deepest reasoning. Never pick max for releases, CI fixes, or routine checklists.`;

/**
 * Step 1 of the 2-step smart router:
 * Uses a fast, ultra-cheap model on Venice (gemini-3-5-flash-lite) to classify the prompt's
 * Artificial Analysis category + tier and tighten/clarify the prompt before Step 2 routes it.
 * Falls back immediately to deterministic weighted classification when Venice is unavailable or slow.
 */
export async function smartTriagePrompt(opts: {
  text: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<SmartTriageResult> {
  const local = classifyPromptForAA(opts.text);
  const fallback: SmartTriageResult = {
    category: local.category,
    tier: "balanced",
    rewrittenPrompt: opts.text,
    reason: `Local classifier (${local.category})`,
    usedLlm: false,
  };

  const apiKey = (opts.apiKey ?? process.env.VENICE_API_KEY ?? "").trim();
  if (!apiKey || opts.text.trim().length < 6) return fallback;

  const model = opts.model ?? "openai-gpt-4o-mini-2024-07-18";
  const fetchImpl = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 5000);

  try {
    const res = await fetchImpl("https://api.venice.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 512,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: TRIAGE_SYSTEM_PROMPT },
          { role: "user", content: opts.text },
        ],
      }),
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content?.trim() ?? "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]) as {
      category?: string;
      tier?: string;
      rewrittenPrompt?: string;
      reason?: string;
    };
    const category = VALID_CATEGORIES.has(parsed.category as AaRoutingCategory)
      ? (parsed.category as AaRoutingCategory)
      : local.category;
    const tier = VALID_TIERS.has(parsed.tier as TriageTier)
      ? (parsed.tier as TriageTier)
      : "balanced";
    const rewrittenPrompt =
      typeof parsed.rewrittenPrompt === "string" && parsed.rewrittenPrompt.trim().length >= 4
        ? parsed.rewrittenPrompt.trim()
        : opts.text;
    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim()
        : `Triaged as ${category} (${tier})`;
    return { category, tier, rewrittenPrompt, reason, usedLlm: true, triageModel: model };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

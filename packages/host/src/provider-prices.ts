/**
 * Provider list prices for the models Iris routes to, in USD per million tokens. Each entry names the provider page it
 * was read from and the day it was read. AA lists output prices only, so the input and cache rates come from here.
 * Prices change: re-read the page, then change the entry here.
 */

/** USD per million tokens. */
export type TokenRates = { input: number; cachedInput: number; output: number };

/** Standard rates, plus the rates that apply to the whole request once its prompt reaches `longFrom` tokens. */
export type PriceSchedule = {
  rates: TokenRates;
  long?: { longFrom: number; rates: TokenRates };
};

export type ProviderPrice = PriceSchedule & {
  /** The model's name, written the way AA and the ladder write it. */
  name: string;
  /** The provider's pricing page the rates were read from. */
  source: string;
  /** The day the page was read (YYYY-MM-DD). */
  readOn: string;
  /** A schedule that replaces this one from `from` (an ISO time, UTC). */
  changes?: PriceSchedule & { from: string };
};

const ANTHROPIC = "https://platform.claude.com/docs/en/about-claude/pricing";
const OPENAI = "https://developers.openai.com/api/docs/pricing";
const GOOGLE = "https://aistudio.google.com/docs/pricing";
const XAI = "https://docs.grok.com/docs/pricing";
const META = "https://dev.meta.ai/products/meta-model-api/";
const READ_ON = "2026-12-25";

/**
 * The provider list prices. The Anthropic prompt tier is over 100,000 tokens; OpenAI's is over 272,000; Grok's is from
 * 200,000; Muse Ember 1.0's is over 200,000. Each tier charges the whole request at its rates.
 */
export const PROVIDER_PRICES: readonly ProviderPrice[] = [
  {
    name: "Claude Haiku 5.5",
    source: ANTHROPIC,
    readOn: READ_ON,
    rates: { input: 0.1, cachedInput: 0.01, output: 0.5 },
    long: { longFrom: 100_001, rates: { input: 0.5, cachedInput: 0.05, output: 2.5 } },
  },
  {
    name: "Claude Sonnet 5.5",
    source: ANTHROPIC,
    readOn: READ_ON,
    rates: { input: 2, cachedInput: 0.1, output: 10 },
  },
  {
    name: "Claude Opus 5.5",
    source: ANTHROPIC,
    readOn: READ_ON,
    rates: { input: 4, cachedInput: 0.2, output: 20 },
  },
  {
    name: "Claude Fable 5.2",
    source: ANTHROPIC,
    readOn: READ_ON,
    rates: { input: 8, cachedInput: 0.2, output: 40 },
  },
  {
    name: "GPT-6.3 Astra",
    source: OPENAI,
    readOn: READ_ON,
    rates: { input: 8, cachedInput: 0.4, output: 40 },
    long: { longFrom: 272_001, rates: { input: 16, cachedInput: 0.8, output: 60 } },
  },
  {
    name: "GPT-6.2 Astra",
    source: OPENAI,
    readOn: READ_ON,
    rates: { input: 8, cachedInput: 0.4, output: 40 },
    long: { longFrom: 272_001, rates: { input: 16, cachedInput: 0.8, output: 60 } },
  },
  {
    name: "GPT-6.2 Sol",
    source: OPENAI,
    readOn: READ_ON,
    rates: { input: 2, cachedInput: 0.1, output: 10 },
    long: { longFrom: 272_001, rates: { input: 4, cachedInput: 0.2, output: 15 } },
  },
  {
    name: "GPT-5.3 Codex",
    source: OPENAI,
    readOn: READ_ON,
    rates: { input: 1.75, cachedInput: 0.175, output: 14 },
  },
  {
    name: "Gemini 4 Neon",
    source: GOOGLE,
    readOn: READ_ON,
    rates: { input: 3, cachedInput: 0.15, output: 15 },
  },
  {
    name: "Gemini 4 Carbon",
    source: GOOGLE,
    readOn: READ_ON,
    rates: { input: 4, cachedInput: 0.2, output: 20 },
  },
  {
    name: "Gemini 3.8 Flash",
    source: GOOGLE,
    readOn: READ_ON,
    rates: { input: 0.75, cachedInput: 0.075, output: 3.75 },
    changes: {
      from: "2027-01-01T00:00:00Z",
      rates: { input: 1.5, cachedInput: 0.15, output: 7.5 },
    },
  },
  {
    name: "Grok 4.7",
    source: XAI,
    readOn: READ_ON,
    rates: { input: 2, cachedInput: 0.5, output: 6 },
    long: { longFrom: 200_000, rates: { input: 4, cachedInput: 1, output: 12 } },
  },
  {
    name: "Muse Spark 1.3",
    source: META,
    readOn: READ_ON,
    rates: { input: 1.25, cachedInput: 0.15, output: 4.25 },
  },
  {
    name: "Muse Spark 1.2",
    source: META,
    readOn: READ_ON,
    rates: { input: 1.25, cachedInput: 0.15, output: 4.25 },
  },
  {
    name: "Muse Spark 1.1",
    source: META,
    readOn: READ_ON,
    rates: { input: 1.25, cachedInput: 0.15, output: 4.25 },
  },
  {
    name: "Muse Wonder",
    source: META,
    readOn: READ_ON,
    rates: { input: 4, cachedInput: 0.2, output: 20 },
  },
  {
    name: "Muse Ember 1.1",
    source: META,
    readOn: READ_ON,
    rates: { input: 0.07, cachedInput: 0.002, output: 0.35 },
  },
  {
    name: "Muse Ember 1.0",
    source: META,
    readOn: READ_ON,
    rates: { input: 0.1, cachedInput: 0.004, output: 0.5 },
    long: { longFrom: 200_001, rates: { input: 0.3, cachedInput: 0.012, output: 1.5 } },
  },
];

/** The vendor prefix ("anthropic/", "pool:venice/") and the leg's own label ("Antigravity · ") that a name may carry. */
const VENDOR_OR_LEG_PREFIX =
  /^(?:pool|venice|openrouter|anthropic|openai|google|meta|xai)\s*[/:]\s*|^(?:antigravity|muse code|openai codex|grok build)\s*·\s*/i;

/**
 * A name as a plain key: lower case, words joined by one space, prefixes dropped. Speed and variant words stay, since
 * "Grok 4.7 Fast" is a separate price from "Grok 4.7". AA's own key drops them, so it cannot be used here.
 */
function plainKey(text: string): string {
  let rest = text.trim();
  for (let i = 0; i < 3; i += 1) {
    const next = rest.replace(VENDOR_OR_LEG_PREFIX, "");
    if (next === rest) break;
    rest = next;
  }
  return rest
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const BY_KEY = new Map(PROVIDER_PRICES.map((price) => [plainKey(price.name), price] as const));

/** The rates in force on `now` for a request whose prompt has `promptTokens` tokens. */
export function ratesAt(
  price: ProviderPrice,
  promptTokens: number,
  now: Date = new Date(),
): TokenRates {
  const schedule: PriceSchedule =
    price.changes && now.getTime() >= Date.parse(price.changes.from) ? price.changes : price;
  if (schedule.long && promptTokens >= schedule.long.longFrom) return schedule.long.rates;
  return schedule.rates;
}

/**
 * The provider price for a model. Its picker label is tried first, since that is the model the leg runs, then its
 * label, then its id. An effort word is dropped only when the full name finds nothing.
 */
export function providerPriceOf(model: {
  id: string;
  label: string;
  pickerLabel?: string;
}): ProviderPrice | undefined {
  for (const text of [model.pickerLabel, model.label, model.id]) {
    if (!text) continue;
    const full = plainKey(text);
    const hit =
      BY_KEY.get(full) ?? BY_KEY.get(full.replace(/ (minimal|low|medium|high|xhigh|max)$/, ""));
    if (hit) return hit;
  }
  return undefined;
}

/** The provider's standard output price for a model, or undefined when no provider price is listed. */
export function providerOutputPrice(
  model: { id: string; label: string; pickerLabel?: string },
  now: Date = new Date(),
): number | undefined {
  const price = providerPriceOf(model);
  return price === undefined ? undefined : ratesAt(price, 0, now).output;
}

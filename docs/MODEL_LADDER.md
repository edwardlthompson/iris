# Model Ladder

Iris maintains a **multi-source benchmark ladder** with full provenance (source, metric, version, effort level, date, and source URL).

## Primary Source of Truth
- **Artificial Analysis Coding Agent Index** (`aa_coding_agent`, default ranking): independent multi-benchmark measure composed of **FrontierCode-AA**, **Terminal-Bench 4.x (AA runs)**, and **SWE-Atlas-QnA / Terminal-Bench Hard**, breaking ties by Terminal-Bench → FrontierCode → cost per task.

## Secondary Sources (Always Visible, Never Hidden)
- **CursorBench** (`cursor.com/cursorbench`): score, explicit version (`4.0` vs `4.1`), effort level (`low` / `medium` / `high` / `xhigh` / `max`), cost/tokens/steps.
- **LLMBenchmark.ai** (`https://api.llmbenchmark.ai/v1/export`, CC BY 4.0, free, no key): daily high-frequency refresh covering coding, agentic, reasoning, math, knowledge, design, and overall indices.
- **BenchLeader & BenchLM.ai**: secondary consensus and independent reference boards.
- **Artificial Analysis Intelligence Index** (`GPQA`, `HLE`), **SWE-bench**, and **Aider Polyglot**: inspectable per-model without mixing disparate sources into an opaque average.

## Provenance & Disagreement Rules
- Missing scores stay empty (`null`) — never invented.
- When the primary AA rank and CursorBench rank diverge by `>= 3`, `buildMultiSourceLadder()` in `packages/host/src/benchmark-ladder.ts` surfaces a `disagreement` indicator.
- Users can override the default ranking in the Model Ladder UI by switching to any category or AA component, and click any dot/row to inspect exact source links, effort levels, and run dates.

## Routing ladder chart
- The settings page's bar is built by `packages/host/src/ladder-plan.ts`. Each category's rungs are the AA frontier over price, with weak steps collapsed (`frontierRungs`). Each status recomputes them from the live AA ladder, with no second cache.
- **The rung rule:** sort by AA output price. Keep a model only when its AA score is strictly higher than every cheaper model. Collapse a step into the rung before it when it buys under 2 AA points per doubling of price, or costs under 1.25x that rung. The higher score wins the collapse. The dearest rung is never collapsed, because it is the failure step.
- **Choosing a rung:** `difficultyIndex` maps a difficulty 1-5 onto the funded rungs. Presets clip with `presetCeiling`: Savings under $1.50, Balanced under $5, Expensive up to the difficulty-4 rung (the dearest only for a deepest prompt).
- **Failover:** `rungFailoverOrder` tries the rungs above the pick first, then the rungs below.
- **Mid-run:** `shiftRung` moves one rung. It escalates on failure or a large change, and steps down on a small one, never below the route's floor.
- **Triage:** Stage 1 (`smartTriagePrompt`) returns the category, a difficulty 1-5 and a `deepest` flag. It does not name a model or a tier. `pickBenchmarkTriageModel` picks the cheapest triage model that scores at least 25 on AA coding.
- The Routing ladder page (`apps/phone/www/ladder-plan-view.js`) shows the bar above "By performance tier": one chip per complication type (default Coding agent work), an equal-width segment per rung with its model, AA score and output price, and cap marks. Unfunded rungs are dimmed. Segment colours run violet (cheapest) to red (dearest).
- The Model Ladder's **Routing ladder (what Iris routes to)** option draws the same line-fill chart as **AA Coding Agent**, using the AA Coding Agent scores the router orders by. Unfunded models dim, and the red frontier stops at the best funded model. `apps/phone/www/ladder-routing-chart.js` is no longer drawn by the chart.
- The frontier only marks points that are not beaten on both cost and score, so a funded model can sit off the line. Use the dimmed/funded state to see what is routable.

## Funding on the Pareto chart
- The host's per-model list (`models` in each status, with `remainingPct`) reaches the overlay through `getHostModels` in `apps/phone/www/boot.js`. A benchmark card is matched to a host model by name (`modelKey` in `ladder-access.js`, the same rules as the host's `canonicalModelKey`).
- A card is **funded** when a matching host row has quota left. Unfunded cards are dimmed. Before the host reports, nothing is dimmed and the chart says it is waiting.
- The **funded frontier** (red dashed line and the right-hand list) is computed over funded cards only. The **all-model frontier** (grey dotted line) is kept, so the gap between them shows how far the funded models fall short of the best unfunded ones.
- Host models with no benchmark score cannot be placed on the chart. The note under the legend names them.
- Access by company (`accessOf`) is now only the fallback before the host reports.

## Tiers, prices and each leg's models
- **Tier:** the AA output price band (`AA_BAND_FLOORS` in `aa-tier.ts`: $5 and up is Expensive, $1.50 and up is Balanced, else Savings). A row is priced from the model it runs: its picker label first, then its label, then its id. Only a model AA does not list falls back to its provider's list price, and only a model with neither is tiered by name.
- **Prices:** `packages/host/src/provider-prices.ts` holds each provider's list price (input, cache read, output), with the page it came from and the day it was read (2026-12-25). The rates change with the prompt length: Haiku 5.5 above 100,000 tokens, GPT-6.2 and GPT-6.3 Astra and Sol above 272,000, Grok 4.7 from 200,000, Muse Ember 1.0 above 200,000. Gemini 3.8 Flash moves to its 2027 rates on 1 January 2027. The cost estimate uses these rates. A model with no provider price keeps the AA-based estimate.
- **Each leg's models:** Claude Code runs Haiku 5.5, Sonnet 5.5, Opus 5.5 and Fable 5.2. Antigravity runs Claude Opus and Sonnet 5.5, Gemini 4 Neon and Carbon, Gemini 3.8 Flash and GPT-OSS 120B. Grok Build runs Grok 4.7. Muse Code runs Muse Wonder, Muse Spark 1.1 to 1.3, and Muse Ember 1.0 and 1.1. OpenAI Codex runs GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol and GPT-5.3 Codex.
- **Not on the ladder:** Kiro, fx, GitHub Copilot and Pi. Each chooses its models inside its own CLI at run time, and each bills by credit, by usage or by its provider, so there is no static per-token row to price.
- **Bot route:** Codex rows run in the chat route. The bot route has no Codex leg yet, so a Codex rung is skipped there (`bot-cli-fallback.ts`).
- **Dominance:** a funded model that a cheaper one beats on both AA score and price is left out of the fallback order (`dominated` in `model-ladder.ts`). With Haiku 5.5 funded, Gemini 3.8 Flash (AA 15.5 at $3.75) is left out.

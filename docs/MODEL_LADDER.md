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
- The router does not use the Pareto chart. It uses `packages/host/src/ladder-plan.ts`: per tier (Savings → Expensive), the funded models ordered by AA coding score, sent as `ladderPlan` in each status.
- The Model Ladder's **Routing ladder (what Iris routes to)** option draws the same line-fill chart as **AA Coding Agent**, using the AA Coding Agent scores the router orders by. Unfunded models dim, and the red frontier stops at the best funded model. `apps/phone/www/ladder-routing-chart.js` is no longer drawn by the chart.
- The frontier only marks points that are not beaten on both cost and score, so a funded model can sit off the line. Use the dimmed/funded state to see what is routable.

## Funding on the Pareto chart
- The host's per-model list (`models` in each status, with `remainingPct`) reaches the overlay through `getHostModels` in `apps/phone/www/boot.js`. A benchmark card is matched to a host model by name (`modelKey` in `ladder-access.js`, the same rules as the host's `canonicalModelKey`).
- A card is **funded** when a matching host row has quota left. Unfunded cards are dimmed. Before the host reports, nothing is dimmed and the chart says it is waiting.
- The **funded frontier** (red dashed line and the right-hand list) is computed over funded cards only. The **all-model frontier** (grey dotted line) is kept, so the gap between them shows how far the funded models fall short of the best unfunded ones.
- Host models with no benchmark score cannot be placed on the chart. The note under the legend names them.
- Access by company (`accessOf`) is now only the fallback before the host reports.

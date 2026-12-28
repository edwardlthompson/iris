# Feature: Reference-project adaptations (`sprint/92-adapt`)

> Tracks brief rows `S92-01`–`S92-14` (recorded on `BUILD_PLAN.md` as `S93-01`–`S93-14` because `S92` is already used by the `llama.cpp` block; see `docs/DECISIONS.md` `AD-1`). Branch: `sprint/92-adapt`.

## Licence table (Section 1 gate — read 2026-12-27 from GitHub API / raw `LICENSE`)

| Project | Pinned Commit SHA | Licence (SPDX) | File | Verdict | NOTICE entry |
|---|---|---|---|---|---|
| `AlexsJones/llmfit` | `055221ae6cadc70e3a9dd513eef2ebc544cf7073` | `MIT` | `LICENSE` | `copy` | Yes |
| `Andyyyy64/whichllm` | `540ce02af614418a17daf2ea0637fd2702c5e1ce` | `MIT` | `LICENSE` | `copy` | Yes |
| `benji0383/LLM-Manager` | `a536608d4c1564c03c3cf524dd7db07fac6acc70` | `MIT` | `LICENSE` | `copy` | Yes |
| `caiovicentino/opencode-remote` | `3116f38867078ba07338accc2fec1059f8e5fdc5` | `AGPL-3.0` | `LICENSE` | `reference only` | No (clean-room) |
| `ArmorerLabs/Armorer-Gauntlet` | _unreadable (HTTP 404)_ | _unreadable_ | _missing_ | `STOPPED — licence unreadable` | No |
| `lm-sys/RouteLLM` | `0b64fdafe049e596a3f5657c219329f24af24198` | `Apache-2.0` | `LICENSE` | `adapt` | Yes |
| `shravaniwaghmare73/llm-cost-gateway` | `1e06bdddf13f7198b659029907e442926a3c8d9e` | `MIT` | `LICENSE` | `copy` | Yes |
| `WyattAu/model-router` | `40df73ab7a585ebc00f9053a27fe8579f2e1b60d` | `Apache-2.0` | `LICENSE` | `adapt` | Yes |
| `akitaonrails/ai-memory` | `233cb2688095792664708bf2828a4a21c0452c72` | `MIT` | `LICENSE` | `copy` | Yes |
| `jpbaking/agent-guardrails` | `b024fee164d9b2f3b26ac3423285454ad8cd2c7f` | `0BSD` | `LICENSE` | `copy` | Yes |
| `sohrabTT/local-agent-guard` | `356a27a6ae8c44f550064b70107a63e8b12753f3` | `MIT` | `LICENSE` | `copy` | Yes |
| `OrchestratorInc/agent-orchestrator` | `1bed23de28c3837d9c2e8e1a56bde749943e6158` | `Apache-2.0` | `LICENSE` | `adapt` | Yes |
| `LostRuins/koboldcpp` | `e44117d70a35033d38ba231ba7930f167ead5358` | `AGPL-3.0` | `LICENSE.md` | `reference only` | No (clean-room) |
| `Mozilla-Ocho/llamafile` | `a8022388d26e25ec7f7d4bd34a020662ac16a250` | `Apache-2.0` | `LICENSE` | `adapt` | Yes |

> Corrections vs. brief table: `lm-sys/RouteLLM` is `Apache-2.0` (not `MIT`), `caiovicentino/opencode-remote` is `AGPL-3.0` (`reference only`), `Mozilla-Ocho/llamafile` raw `LICENSE` verified as `Apache-2.0`, and `ArmorerLabs/Armorer-Gauntlet` returned HTTP 404 (row `S93-06` stopped cleanly per Section 1 & Section 7).

## Acceptance criteria

- ✅ Licence table complete with pinned SHAs and zero blank verdicts; `NOTICE` covers every `copy`/`adapt` entry.
- ✅ `S93-02` quant-to-VRAM fit table (`local-fit.ts`) with MoE active-parameter bandwidth estimate.
- ✅ `S93-03` local model scoring so scored locals can occupy a rung; unscored fall to free tier.
- ✅ `S93-04` engine supervision interface (`stopped`/`loading`/`ready`/`failed` + GPU read) driving two stub engines independently.
- ✅ `S93-05` blind relay forwarding sealed frames without reading them or holding keys.
- ❌ `S93-06` `"Ready for instructions"` push state — **STOPPED**: `ArmorerLabs/Armorer-Gauntlet` HTTP 404 / licence unreadable.
- ✅ `S93-07` router eval harness reporting cost and pass rate across 3 thresholds.
- ✅ `S93-08` `cascade` first-class route verb recording every attempt.
- ✅ `S93-09` per-source circuit breaker (3 failures/hr → 1h open) + monthly budget cap.
- ✅ `S93-10` memory decay & extractive compression replacing 6,000-char truncation.
- ✅ `S93-11` protected-branch push guard refusing `main`, allowing sprint branches.
- ✅ `S93-12` argument-level allowlist matching (compound shell commands ask; bare `git status` passes).
- ✅ `S93-13` ledger `delegate_run` task → branch → worktree creation and cleanup on delete.
- ✅ `S93-14` KoboldCpp 4 API dialects reference note & llamafile single-file distribution note.

## Smoke scenario

1. _Given_ `sprint/92-adapt` modules are built and unit-tested
2. _When_ `pnpm --filter @iris/host test` runs
3. _Then_ all adaptation tests pass, including licence/NOTICE verification and regression tests that fail on the old behavior.

## Container map

| Layer | Path |
|---|---|
| Fit table | `packages/host/src/local-fit.ts` |
| Local scoring | `packages/host/src/local-score.ts`, `packages/host/src/model-ladder.ts`, `packages/host/src/ladder-plan.ts` |
| Engine supervision | `packages/host/src/engine-supervisor.ts` |
| Blind relay | `packages/host/src/blind-relay.ts` |
| Router eval | `packages/host/src/router-eval.ts` |
| Cascade | `packages/host/src/route-cascade.ts` |
| Breaker & budget | `packages/host/src/source-breaker.ts` |
| Memory decay | `packages/host/src/bot-memory.ts` |
| Branch guard | `packages/host/src/branch-guard.ts` |
| Arg allowlist | `packages/host/src/arg-allowlist.ts`, `packages/host/src/pool-tools.ts` |
| Task worktree | `packages/host/src/ledger-worktree.ts` |
| Notes | Section below (`S93-14`) |

## Tests

- Automated: yes — `packages/host/src/adaptations-licence.test.ts` plus one test file per implemented row.

## Fallback validation

- Command: `bash scripts/verify.sh` (targeted: `pnpm --filter @iris/host test -- src/adaptations-licence.test.ts`)

## Open items

- None open (`S93-01`–`S93-05` and `S93-07`–`S93-14` complete).
- ❌ `S93-06` (`ArmorerLabs/Armorer-Gauntlet` HTTP 404 — licence unreadable)

## Reference architecture notes (`S93-14`)

### KoboldCpp — four API dialects (`LostRuins/koboldcpp`, AGPL-3.0, reference only)

Clean-room summary of how one local inference server can serve disparate clients on a single port (default `5001`) without external translation proxies:

1. **Native Kobold API (`/api/v1/*`, `/api/extra/*`):** completion (`POST /api/v1/generate`), SSE streaming (`POST /api/extra/generate/stream`), abort (`POST /api/extra/abort`), token counting (`/api/extra/tokencount`), and loaded-model metadata (`GET /api/v1/model`).
2. **OpenAI-compatible API (`/v1/*`):** `POST /v1/chat/completions`, `POST /v1/completions`, `GET /v1/models`, embeddings (`/v1/embeddings`), audio transcription/speech (`/v1/audio/*`), and image generation (`/v1/images/generations` or `/sdapi/v1`).
3. **Anthropic-compatible API (`/v1/messages`):** accepts Claude Messages payloads (system prompt, alternating turns) and translates them onto the loaded local model template.
4. **Ollama dialect compatibility:** clients expecting Ollama's HTTP structure can point at the OpenAI-compatible bridge (or bind port `11434` when acting as a drop-in replacement).

*Design takeaway for Iris:* keep Iris's `llamacpp` leg speaking `/v1/chat/completions` + `/v1/models` + `/health`, and keep any future dialect bridge isolated behind an adapter instead of coupling engine supervision to one client schema.

### llamafile — single-file distribution model (`Mozilla-Ocho/llamafile`, Apache-2.0, adapt)

Key packaging properties documented from `Mozilla-Ocho/llamafile` (`a8022388d26e25ec7f7d4bd34a020662ac16a250`; see `NOTICE`):

- Compiles `llama.cpp` with **Cosmopolitan Libc** into a single **Actually Portable Executable (APE)** runnable across Windows, macOS, Linux, and BSD without separate per-OS installers or runtime DLL sets.
- Embeds GGUF model weights inside the executable's zip archive with **page-aligned, uncompressed storage** so the OS maps weights directly via `mmap` with zero extraction step and fast startup.
- Trade-off vs. Iris's supervised `llama-server`: single-file `.llamafile` simplifies air-gapped sharing for smaller models, but models above ~4 GB hit OS executable/zip limits on Windows and tie runtime updates to re-downloading the entire weight blob. Iris therefore keeps runtime (`llama-server`) and weights (`.gguf` under `~/.iris/models/llamacpp/`) decoupled while borrowing the checksummed zero-setup mental model.

## Additional clean-room adaptations (2026-12-28)

Verified via GitHub API on 2026-12-28; all three are permissively licensed and recorded in `NOTICE` entries 12–14. (Kept outside the 14-row `S93-01` table above so `adaptations-licence.test.ts` remains exact.)

- **`CopilotKit/OpenBot`** (`b267acafb2f9aed9a8c8182c3fdb774f6b28ad63`, `MIT`, `adapt`, `NOTICE` #12) — Clean-room mid-turn steering queue & check-in offers (`openbot-steer.ts`), approval outcome wording, standing rules & unified retry/exhaustion classifier (`openbot-policy.ts`), and routine checklist enforcement, Chief-of-Staff schedule & findings log (`openbot-routines.ts`). Optional upstream CopilotKit cloud service is excluded; Iris remains 100% self-hosted/FOSS.
- **`opensandbox-group/OpenSandbox`** (`614dca01e248af8c9ada1aabb581a07b024c54ca`, `Apache-2.0`, `adapt`, `NOTICE` #13) — Clean-room lifecycle state machine, egress policy evaluator, and HTTP client matching `specs/sandbox-lifecycle.yml`, `specs/egress-api.yaml`, and `specs/execd-api.yaml`, with automatic fallback to Iris's local `os-sandbox.ts` (`opensandbox.ts`).
- **`colbymchenry/codegraph`** (`18f594fa14876a095fc5481fb95836c2a7f89ac9`, `MIT`, `adapt`, `NOTICE` #14) — Clean-room persistent hash-keyed code knowledge graph (`imports`/`calls`/`extends`, callers/callees, BFS impact radius), bounded answer-freshness hash validator, and prove-it cross-call explore dedup (`codegraph.ts`). Optional external `@colbymchenry/codegraph` MCP recipe added to `docs/MCP_RECIPES.md`.
- **Replit Free Mode** (`https://replit.com/blog/replit-introduces-free-mode`, proprietary/UI-only) — Registered honestly in `LEG_CATALOG` as `replit` (`replit-leg.ts`) with `headless: false` workspace-handoff & cooldown allowance tracking; no scraping, auth bypass, or fake API.
- **`NousResearch/hermes-agent`** (`985c9fe317d169a1d5d23bc432d8a70b8a7d87c7`, `MIT`, `adapt`, `NOTICE` #15) — Clean-room live voice chat model plugin registry (`grok-live`, `gemini-live`, `gpt-live`, `elevenlabs-live` opt-in, `auto`, `chained`), credential resolver without secret leakage, ephemeral session descriptors, and shared one-voice delegation policy (`voice-live-plugins.ts`). Reviewed `v1.1.1`/`v1.1.2` rollup (2026-12-28): `error-redact.ts` hardened to strip failed-query parameter values (`api_key`, `apikey`, `refresh_token`, `client_secret`, `secret`, `password`, `auth`, `signature`, `sig`, `session`).
- **`CVE-2026-160584` audit (2026-12-28):** Audited `packages/host/src/connectors/mcp-*.ts`, `device-bridge-mcp*.ts`, `claude-activity-hook.ts`, and `permission-hook.ts` — confirmed zero `spawn`/`exec`/`execSync`/`shell: true` calls or shell interpolation of MCP server names.
- **`vLLM v0.36.0` Anthropic `/v1/messages` evaluation (2026-12-28, `[HUMAN]` decided — Option 1):** Owner confirmed keeping `llama.cpp` as Iris's primary local leg on single-GPU Windows (`RTX 4090`, 24 GB) due to lower overhead and GGUF sharing with ComfyUI; `vLLM` is deferred until Linux/multi-GPU hardware is needed. `local-fit.ts` now enforces the `>= 7.0` CUDA compute capability floor (`llmfit v1.1.28`) and Windows multi-GPU VRAM pooling (`effectiveMultiGpuVramGb`).

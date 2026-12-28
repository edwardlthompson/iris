# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 41 · LOCAL 41 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **41 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Inspiration registry:** [docs/INSPIRATION.md](docs/INSPIRATION.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2026-12-27)

**Today (2026-12-27):** added 39 code-verified **Inspiration Parity Gaps** (`INSP-01`–`INSP-39`) below directly from auditing all 14 sections (244 repos) of [docs/INSPIRATION.md](docs/INSPIRATION.md) against Iris's live codebase, and fixed Argus CLI timeout/orphan cancellation (`99172c5`). Archived as done in [COMPLETED_TASKS.md](COMPLETED_TASKS.md): `ECC-01`–`ECC-07` (`WorldFlowAI/everything-claude-code` / canonical MIT `affaan-m/ECC` clean-room parity modules + [docs/INSPIRATION.md](docs/INSPIRATION.md) 244-repo registry & News Bot scanner), `S90-01`–`S90-15`, `S91-01`–`S91-07`, `S92-01`–`S92-11` (`llama.cpp` leg + Muse Glimmer 1.5 + `LEG_CATALOG` card & uninstall), `S93-01`–`S93-05` & `S93-07`–`S93-14` (`sprint/92-adapt`), cross-bot read-only feed awareness (`feed-context.ts`), `S90-H1`/`S92-H1` (`OD-1`/`OD-2`), `S90-A1`, `S90-A2`, and `S92-A1`–`S92-A3`.

**Prior (2026-12-26):** archived as done: #172, #174, #177, #186 (superseded), #187–#196, `S87-01`–`S87-22`, `S87-H1`/`H2`, and `S87-A1`–`A4` (see [COMPLETED_TASKS.md](COMPLETED_TASKS.md)). `#117`–`#157`, `#158`–`#163` are also archived. Owner confirmed `BL-1` (Google Cloud OAuth), `BL-2` (Slack/SMTP), and `#197` stay paused in Backlog.

GitHub (read 2026-12-20): 0 issues · 0 open PRs · 0 Dependabot alerts. Parked on purpose: the Backlog below (⏸). Hygiene is owned by the Monday cron and Dependabot.

## How to read this board

| Mark | Meaning |
| ---- | ------- |
| 🔲 · ✅ · ❌ | open · done · blocked (with a reason) |
| ⏸ | parked by the owner, or until an OAuth, credential or hardware prerequisite exists; not counted as open |
| `AGENT` · `HUMAN` · `ADB` · `AUTO` | code · a person · the paired test phone (`adb -s <serial>`) · CI or scripts |
| `[LOCAL]` · `[CLOUD]` | AGENT rows only: This Computer · Cursor Cloud |

Row format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first. Each open row has a number, `**#N**`, so it can be called out in chat.

**Smoke gate (hard stop):** after every `[AGENT]` row, `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass. Template gates: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` when touching template paths.

**Product (do not drift)** — auto-managed from `AGENT.md`; do not hand-edit inside the markers. Read `AGENT.md` before any sprint row.

<!-- product-brief-sync:begin -->
Self-hosted phone remote for coding agents with cost-aware routing (direct or pool).
Keywords: iris, remote, pwa, routing, acp, e2ee, litellm, pool, proteus, chrysaor
<!-- product-brief-sync:end -->

## Open work

### Local agent (This Computer)

Bot parity plan: [docs/specs/bot-parity-plan.md](docs/specs/bot-parity-plan.md). Feature gaps: [GAP_LIST.md](GAP_LIST.md) — **when any** `[P0]`**–**`[P3]` **row below is marked ✅ done, also mark the matching item ✅ in** `GAP_LIST.md`**.**

<!-- local-agent-lane:begin -->
- 🔲 [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md
- ❌ [AGENT][LOCAL] **S93-06** (brief S92-06) "Ready for instructions" push state — stopped: `ArmorerLabs/Armorer-Gauntlet` HTTP 404 / licence unreadable — scope: none
<!-- local-agent-lane:end -->

### Cloud agent (Cursor Cloud)

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

### Owner decisions and device checks

Rows here are `🔲 [HUMAN]` (a decision from the owner) or `🔲 [ADB]` (the paired test phone).

_None prior. The restart approval in #191 covers repeat host restarts. #186 is superseded and archived._

_None open._

### Backlog (paused rows, grouped 2026-12-26 — `BL-1`, `BL-2`, `BL-6`, `BL-7`)

Parked on purpose per [docs/DECISIONS.md](docs/DECISIONS.md) (`BL-1`–`BL-8`). Outlook/Teams (`#154`), WhatsApp/Signal/iMessage (`#155`), Jira/Asana/Trello/Apple Mail (`#156`), and OSS Windows code signing (`#157`) were promoted to the active lane above.

- ⏸ [HUMAN] Provide Google Cloud OAuth client / refresh token in `~/.iris/connectors.json` (unblocks live smoke of `#134`, never paste into chat or repo; `BL-1`) — scope: none (owner action)
- ⏸ [HUMAN] Provide Slack token & SMTP password in `~/.iris/connectors.json` (unblocks live smoke of `#135`–`#136`; `BL-2`) — scope: none (owner action)
- ⏸ [AGENT][LOCAL] macOS desktop packaging, `caffeinate` power-inhibit, macOS Quick Capture hotkey & macOS notarization (`D-006`/`C-027`/`D-009`/`D-007` macOS, `BL-6`) — scope: apps/desktop/,packages/host/src/
- ⏸ [AGENT][LOCAL] iOS companion app (`D-011` iOS, `BL-7` — requires macOS/Xcode + \$99/yr Apple Developer) — scope: apps/phone/
- ⏸ [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md Blocked on device/BIOS (re-checked 2026-12-20): `8bf09993` (`CPH2655`) is still on Android 17 (API 37, `CP2A.260605.016`), `R52T10C5SEP` (`SM_T875`) is on Android 13 (API 33), and `VirtualizationFirmwareEnabled=False` prevents booting `android18-beta2.avd` until AMD SVM is enabled in BIOS. Paused 2026-12-26: needs a device or emulator that runs Android 18. The attached phones run Android 17 (8bf09993) and Android 13 (R52T10C5SEP), and the Android 18 AVD does not boot until AMD SVM is enabled in the BIOS, which is an owner change.
- ⏸ Bump Tauri to `2.14.x` when crates.io lists it. Blocked: the newest `tauri` 2.x on crates.io is `2.13.1` (checked 2026-12-23). The removed runtime types are unused in Iris; see [docs/specs/tauri-2-14-bump-plan.md](docs/specs/tauri-2-14-bump-plan.md). — Label: [AGENT][LOCAL] · Priority: P2 · https://v2.tauri.app/release/tauri-runtime-wry/ Re-checked 2026-12-26: crates.io still lists 2.13.1 as the newest stable release.
- ⏸ [AGENT][LOCAL] [P2] **#197** Muse Glimmer 1.5 install by GGUF import. Ollama cannot pull its build by tag (the 15.7 GB Q4_K file in meta-models/Muse-Glimmer-1.5-30B-GGUF is not a valid tag), so the only route is downloading that file and importing it into Ollama from the local file. That keeps about 15.7 GB on disk. Paused 2026-12-26 (confirmed by owner): skip / leave paused to save 15.7 GB disk; the owner's download approval covers test files that are deleted afterwards. — scope: packages/host/src/local-llm-install.ts, apps/phone/www/legs-list-model.js

## Inspiration Parity Gaps (audited 2026-12-27 from `docs/INSPIRATION.md`, all 14 sections / 244 repos)

Every row below is verified against Iris's live source files (no separate gap file). Reference-only/AGPL repos are clean-room only; MIT/Apache-2.0 adaptations require `NOTICE` entries. Checkpoint: [`docs/STATE.md`](docs/STATE.md).

### Section 1 — Agentic CLI Harnesses, Toolkits, Skills & Prompt Frameworks

- 🔲 [AGENT][LOCAL] **INSP-01** [P2] Add ACP CLI leg specs for `opencode` (`sst/opencode`), `gemini-cli` (`google-gemini/gemini-cli`), `goose` (`block/goose`), and `qwen-code` (`QwenLM/qwen-code`); `cli-leg-specs.ts` currently covers `cursor`, `antigravity`, `grok`, `codex`, `muse`, `kiro`, `fx`, `copilot`, `pi` — scope: packages/host/src/cli-leg-specs.ts, packages/host/src/legs.ts
- 🔲 [AGENT][LOCAL] **INSP-02** [P2] Upgrade `symbol-index.ts` from regex `git grep` to Tree-sitter AST + import-graph ranked repo map (`Aider-AI/aider`, `tree-sitter/tree-sitter`) with token-budgeted slicing — scope: packages/host/src/symbol-index.ts
- 🔲 [AGENT][LOCAL] **INSP-03** [P2] Wire the new `affaan-m/ECC` modules into live turn loops: `strategic-compact.ts` advisories into `pool-runtime.ts`, `diff-hygiene-audit.ts` into post-edit/stop verification, `context-modes.ts` (`dev`/`research`/`review`) into `p2-session-modes.ts`, and opt-in `session-pattern-eval.ts` at session end — scope: packages/host/src/pool-runtime.ts, packages/host/src/p2-session-modes.ts, packages/host/src/control.ts
- 🔲 [AGENT][LOCAL] **INSP-04** [P3] Add `obra/superpowers`-style spec→worktree→TDD→review workflow presets and `OthmanAdi/planning-with-files` resume-anchor helper for multi-turn autonomous runs — scope: packages/host/src/slash-commands.ts, packages/host/src/goal-loop.ts

### Section 2 — Phone Remotes, Multi-Device Sync, Blind Relays & E2EE

- 🔲 [AGENT][LOCAL] **INSP-05** [P2] Package `blind-relay.ts` into a standalone deployable WebSocket relay server (`packages/relay-core` + CLI/Docker) matching `getpaseo/paseo` / `slopus/happy` sealed-frame transport — scope: packages/relay-core/, packages/host/src/blind-relay.ts
- 🔲 [AGENT][LOCAL] **INSP-06** [P3] Add `amantus-ai/vibetunnel` Git Follow Mode (auto-track active branch switches on phone diff/live panes) and `/continue-remote` CLI-to-phone session handoff (`ishaquehassan/claude-remote-terminal`) — scope: packages/host/src/session-importer.ts, apps/phone/www/diff-sheet.js
- 🔲 [AGENT][LOCAL] **INSP-07** [P3] Add self-hosted `ntfy` / `gotify` push-delivery adapter alongside Web Push / FCM so de-Googled Android receives approval/turn alerts without proprietary cloud lock-in — scope: packages/push/, packages/host/src/turn-notice.ts

### Section 3 — Model Routing, Cost Optimization, Gateways & LLM Proxies

- 🔲 [AGENT][LOCAL] **INSP-08** [P2] Track prompt-cache hit/miss token ratios and cached-token savings per provider/turn (`Helicone/helicone`, `maximhq/bifrost`, `Portkey-AI/gateway`) inside `cost-ledger.ts` and phone cost views — scope: packages/host/src/cost-ledger.ts, packages/host/src/usage-products.ts, apps/phone/www/costs-sheet.js
- 🔲 [AGENT][LOCAL] **INSP-09** [P2] Add multi-format proxy normalization (`QuantumNous/new-api`: OpenAI Responses/Realtime, Anthropic Messages, Gemini, Rerankers) and unified reasoning-effort flag passthrough across pool/CLI legs — scope: packages/host/src/pool-runtime.ts, packages/host/src/cli-leg-specs.ts
- 🔲 [AGENT][LOCAL] **INSP-10** [P3] Upgrade Stage-1 routing with session-aware complexity classification calibrated by `router-eval.ts` (`vllm-project/semantic-router`) plus weighted channel auto-disable/backoff (`Portkey-AI/gateway`) — scope: packages/host/src/smart-triage.ts, packages/host/src/source-breaker.ts
- 🔲 [AGENT][LOCAL] **INSP-11** [P2] Enforce grammar/JSON-Schema structured outputs (`dottxt-ai/outlines`, `guidance-ai/guidance`) for Stage-1 triage and local-model tool-call JSON — scope: packages/host/src/smart-triage.ts, packages/host/src/llamacpp-ensure.ts

### Section 4 — Local LLM Servers, Quant Fitting, Model Catalogs & Hardware Probes

- 🔲 [AGENT][LOCAL] **INSP-12** [P2] Unify `engine-supervisor.ts` (`stopped`/`loading`/`ready`/`failed` + GPU probe) across `ollama`, `comfyui`, `audio` (Kokoro), and `llamacpp` so every local engine shares one health/restart state machine (`benji0383/LLM-Manager`) — scope: packages/host/src/engine-supervisor.ts, packages/host/src/legs.ts
- 🔲 [AGENT][LOCAL] **INSP-13** [P2] Add `ikawrakow/ik_llama.cpp` hybrid CPU-GPU MoE offload flags (`--n-cpu-moe` / tensor split) and extend `local-fit.ts` with `IQ3_XXS`, `IQ2_XXS`, `UD-Q3_K_XL` quants for oversized MoE models on 24 GB GPUs — scope: packages/host/src/llamacpp-flags.ts, packages/host/src/local-fit.ts
- 🔲 [AGENT][LOCAL] **INSP-14** [P3] Add cross-vendor VRAM probing (`ROCm/rocm-smi` for AMD GPUs, Apple Metal unified memory) alongside NVIDIA `nvidia-smi` so `llamacpp-vram-guard.ts` adapts cleanly to non-NVIDIA hosts — scope: packages/host/src/image-hardware.ts, packages/host/src/llamacpp-vram-guard.ts
- 🔲 [AGENT][LOCAL] **INSP-15** [P3] Add optional OpenAI-compatible local engine adapters for `vllm-project/vllm`, `sgl-project/sglang`, and `ml-explore/mlx-lm` plus pre-download GGUF metadata inspection (`huggingface/huggingface_hub`) — scope: packages/host/src/llamacpp-install.ts, packages/host/src/local-llm-catalog.ts

### Section 5 — Multi-Agent Orchestration, Worktrees, Swarms & Autonomous Loops

- 🔲 [AGENT][LOCAL] **INSP-16** [P2] Add `.worktreeinclude` artifact copying (`.env`, local certs) into `ledger-worktree.ts` & `bot-worktree.ts` and expose tmux-free `Busy` / `Waiting` / `Idle` worker state chips (`kbwo/ccmanager`) — scope: packages/host/src/ledger-worktree.ts, packages/host/src/bot-worktree.ts, apps/phone/www/ledger-panel.js
- 🔲 [AGENT][LOCAL] **INSP-17** [P2] Add dependency-edge graph (`dependsOn`, `readyRows()`) to `ledger.ts` (`steveyegge/beads`) so PM orchestrators never dispatch blocked tasks until prerequisites complete — scope: packages/host/src/ledger.ts, packages/host/src/ledger-rules.ts
- 🔲 [AGENT][LOCAL] **INSP-18** [P3] Add `steveyegge/gastown`-style Refinery verify-before-merge queue and Witness stale-worker watchdog (auto-detect stuck PM/worker turns and surface restart actions) — scope: packages/host/src/ledger-audit.ts, packages/host/src/turn-watcher.ts
- 🔲 [AGENT][LOCAL] **INSP-19** [P2] Confirm & wire `delegate_run` to `createLedgerWorktree` and ledger delete cascade to `removeLedgerWorktree`, plus add `snarktank/ralph`-style fresh-context checklist loop mode — scope: packages/host/src/pool-tools.ts, packages/host/src/goal-loop.ts

### Section 6 — Guardrails, Sandboxing, Hooks, Permissions & Security Auditing

- 🔲 [AGENT][LOCAL] **INSP-20** [P1] Upgrade `untrusted-guard.ts` to `meta-llama/PurpleLlama` LlamaFirewall triad parity: `AlignmentCheck` (verify tool calls against user task to block goal drift / indirect injection), `CodeShield` (static unsafe-pattern scan on agent edits before write/commit), and stronger injection heuristics beyond the current single regex — scope: packages/host/src/untrusted-guard.ts, packages/host/src/pool-guard-control.ts
- 🔲 [AGENT][LOCAL] **INSP-21** [P1] Expand secret/PII detection in `untrusted-guard.ts` & `error-redact.ts` beyond the current 5 regexes using `gitleaks/gitleaks` patterns + Shannon entropy scoring and `microsoft/presidio`-style PII masks (email/phone/SSN/cards) — scope: packages/host/src/untrusted-guard.ts, packages/host/src/error-redact.ts
- 🔲 [AGENT][LOCAL] **INSP-22** [P2] Add hardened opt-in Linux `bubblewrap` (`bwrap`) / rootless container sandbox profiles and Windows Job Object network-restriction toggle in `os-sandbox.ts` (replacing regex-only `validateSandboxPathAcls`) — scope: packages/host/src/os-sandbox.ts
- 🔲 [AGENT][LOCAL] **INSP-23** [P2] Integrate optional CLI security sweep wrappers (`google/osv-scanner`, `aquasecurity/trivy`, `semgrep/semgrep`, `ossf/scorecard`) and multi-turn red-team probes (`NVIDIA/garak`, `Azure/PyRIT`) into Iris's audit runner — scope: packages/host/src/eval-agents-cli.ts, packages/host/src/release-watch.ts

### Section 7 — Memory, Context Compression, RAG, Repo Maps & Knowledge Bases

- 🔲 [AGENT][LOCAL] **INSP-24** [P2] Replace `bot-kb.ts`'s 128-dim FNV feature-hashed toy vector (`embedText`) with true local embeddings (via Ollama/`llama.cpp`) plus hybrid BM25 + vector + RRF rerank backed by `asg017/sqlite-vec` or `lancedb/lancedb` (`tobi/qmd`), and upgrade `bot-global-search.ts` beyond substring matching — scope: packages/host/src/bot-kb.ts, packages/host/src/bot-global-search.ts
- 🔲 [AGENT][LOCAL] **INSP-25** [P2] Add temporal validity windows (`validFrom`, `invalidAt`, `supersededBy`) and entity conflict resolution (`getzep/graphiti`, `mem0ai/mem0`) in `bot-memory.ts` / `bot-identity.ts` so stale facts stop contradicting newer turns — scope: packages/host/src/bot-memory.ts, packages/host/src/bot-identity.ts
- 🔲 [AGENT][LOCAL] **INSP-26** [P3] Add `yamadashy/repomix`-style secretlint-filtered, token-counted repo digest exporter for packing clean context bundles for local/small-window models — scope: packages/host/src/pool-local-context.ts, packages/host/src/workspace-file.ts

### Section 8 — Generative UI, Rich Replies, Artifacts, Charts & Document Rendering

- 🔲 [AGENT][LOCAL] **INSP-27** [P3] Version `openui/library.ts` schema (`v2` opt-in extension: `LineChart`, `Tabs`, `Metric`, `Badge`, `Image`) while keeping the 8-component `v1` drift test intact, and evaluate `ag-ui-protocol/ag-ui` event framing & `a2ui-project/a2ui` widget parity — scope: packages/host/src/openui/library.ts, apps/phone/www/openui-island.js
- 🔲 [AGENT][LOCAL] **INSP-28** [P3] Vendor offline `KaTeX/KaTeX` math rendering in `apps/phone/www/` (with `sw.js` precache) and add `apache/echarts`-grade interactive chart zoom/export parity — scope: apps/phone/www/rich-markdown.js, apps/phone/www/sw.js
- 🔲 [AGENT][LOCAL] **INSP-29** [P3] Polish chat ergonomics (`assistant-ui/assistant-ui`, `CopilotKit/CopilotKit`): richer inline tool-call cards, shared-state edit confirmation cards, and one-tap message retry/branch controls across bots — scope: apps/phone/www/bots-thread-html.js, apps/phone/www/live-feed-blocks.js

### Section 9 — MCP Servers, Connectors, Personal Ops & Automations

- 🔲 [AGENT][LOCAL] **INSP-30** [P1] Upgrade `apps/phone/www/mcp-app-view.js` (currently 27 lines, no CSP/negotiation/origin checks) to full `modelcontextprotocol/ext-apps` (`io.modelcontextprotocol/ui`) compliance with `_meta.ui.csp`, capability negotiation, and schema-validated `postMessage` — scope: apps/phone/www/mcp-app-view.js, packages/host/src/connectors/mcp-http.ts
- 🔲 [AGENT][LOCAL] **INSP-31** [P2] Upgrade `pool-browser.ts` from raw `innerText` extraction to structured accessibility-tree snapshots (`microsoft/playwright-mcp`) with optional existing Chrome profile attach, and upgrade `deep-research.ts` with clean Markdown boilerplate stripping (`unclecode/crawl4ai`) — scope: packages/host/src/pool-browser.ts, packages/host/src/deep-research.ts
- 🔲 [AGENT][LOCAL] **INSP-32** [P3] Add `github/github-mcp-server` & `jlowin/fastmcp` starter recipe templates plus `mcp-http.ts` automatic OAuth token refresh and transient-retry backoff — scope: packages/host/src/connectors/mcp-http.ts, docs/MCP_RECIPES.md

### Section 10 — Local Image, Video, TTS & STT Generation

- 🔲 [AGENT][LOCAL] **INSP-33** [P2] Add `SYSTRAN/faster-whisper` (CTranslate2 INT8/FP16) alongside `whisper.cpp` in `stt-transcribe.ts` plus an install/model-download wizard for local STT weights — scope: packages/host/src/stt-transcribe.ts, packages/host/src/voice-install.ts
- 🔲 [AGENT][LOCAL] **INSP-34** [P3] Expand `voice-engines.ts` beyond Kokoro-only with `rhasspy/piper` (low-latency CPU fallback) and optional `resemble-ai/chatterbox` (emotion/zero-shot cloning) — scope: packages/host/src/voice-engines.ts, packages/host/src/tts-providers.ts
- 🔲 [AGENT][LOCAL] **INSP-35** [P3] Replace procedural sine-wave WAV synth in `audio-gen.ts` (`music`/`sfx`) with an optional local generative audio backend, and add `Wan-Video/Wan2.2`, `Lightricks/LTX-Video`, and quantized `FLUX.2-dev` ComfyUI templates with `invoke-ai/InvokeAI`-style edit history UX — scope: packages/host/src/audio-gen.ts, packages/host/src/image-models.ts

### Sections 11–14 — Shell, Evals, Observability, Live CLI Streaming & Ecosystem Radar

- 🔲 [AGENT][LOCAL] **INSP-36** [P3] Add `GoogleChrome/workbox`-aligned offline SW asset budget check and `signpath/signpath-action` automated Windows OSS signing workflow (keep `tauri 2.14.x` parked until crates.io publishes it) — scope: apps/phone/src/sw-assets.test.ts, .github/workflows/
- 🔲 [AGENT][LOCAL] **INSP-37** [P2] Wire `eval-metrics.ts` (`pass@k` / `pass^k` from `sierra-research/tau-bench`) into `eval-regression.ts` & `eval-agents-cli.ts`, add BFCL v4 tool-abstention/multi-turn fixtures (`gorilla-llm/berkeley-function-call-leaderboard`), `promptfoo/promptfoo` YAML suite parity, and tamper-evident eval log hashing (`UKGovernmentBEIS/inspect_ai`) — scope: packages/host/src/eval-regression.ts, packages/host/src/eval-agents-cli.ts
- 🔲 [AGENT][LOCAL] **INSP-38** [P2] Add optional OTLP/HTTP trace exporter in `otel-trace.ts` using OpenTelemetry GenAI semantic conventions targeting self-hosted `langfuse/langfuse` or `Arize-ai/phoenix` — scope: packages/host/src/otel-trace.ts
- 🔲 [AGENT][LOCAL] **INSP-39** [P1] Forward live `stream` events from `tryBotCliFallback` (`bot-cli-fallback.ts:218`, currently `stream: () => {}`) into `bot-run.ts`'s `onLive` feed so Antigravity/Cursor/Grok/Claude bot turns show real-time progress instead of appearing frozen, AND add a rate-limit-free GitHub Atom feed runner (using `ETag`/`If-Modified-Since`) for `inspiration-scan.ts` so News Bot scans work even when `gh api` hits `0/5000` — scope: packages/host/src/bot-cli-fallback.ts, packages/host/src/bot-run.ts, packages/host/src/inspiration-scan.ts

## News Bot to-dos

_Finished News Bot items are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._


## Synced status

Auto-managed. Do not hand-edit inside the markers.

**Open PRs:**

<!-- open-prs-sync:begin -->
_No open Dependabot or Release Please PRs._
<!-- open-prs-sync:end -->

**Template gaps:**

<!-- template-gaps-sync:begin -->
Parent `1.13.2` → `1.13.2` (edwardlthompson/agent-project-bootstrap)

#### Golden Path features
<!-- template-gaps-sync:end -->

**UX & UI inventory:**

<!-- ux-inventory:begin -->
_No UX inventory items._
<!-- ux-inventory:end -->

## Notes

- **Feedback audit (2026-12-06):** inbox empty, no F-xxx rows. See gitignored `CODE_REVIEW.md`.
- **Cloud Mode (Pure API):** when the PC host is unreachable, the phone, PWA and desktop keep working through cloud/API paths. Default is always Local; Cloud and Auto need confirmation. Spec: [docs/features/cloud-mode.md](docs/features/cloud-mode.md), judgment calls in [that doc](docs/features/cloud-mode.md#judgment-calls-2026-12-12). Not in that doc: the bot monthly caps in `bot-multimodel.ts` still use UTC months, as a separate ledger left for a follow-up.
- **Image generator gaps (audit 2026-12-12):** no open rows. Rows 35 and 36 are archived.

## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–40, the 2026-12-03 and 2026-12-06 feedback rounds, and the Phone UI absorb are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`). Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).
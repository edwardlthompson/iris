# Iris — GitHub Inspiration & Parity Registry

> Canonical registry of every GitHub project Iris has already adapted from, builds on, benchmarks against, or should watch for new ideas, features, and fixes.
>
> **Licence rule:** Never copy code from `AGPL-3.0`, `GPL`, or unlicensed repos (`Reference` only — clean-room reimplementation). `copy`/`adapt` from `MIT`, `Apache-2.0`, `BSD`, or `0BSD` requires a pinned commit SHA and entry in [`NOTICE`](../NOTICE). See [`docs/features/adaptations.md`](features/adaptations.md).
>
> **Automated scanning:** Parsed directly by `packages/host/src/inspiration-scan.ts` (`parseInspirationFile`). Iris's daily **News Bot** uses `Watch` and `Adapted` rows to surface notable upstream releases, security shifts, and stealable UX/runtime ideas into `BUILD_PLAN.md` → `## News Bot to-dos`.

**Status legend:** `Adapted` (pattern implemented / listed in `NOTICE`) · `Dependency` (core runtime/tool/library) · `Reference` (clean-room / licence-restricted / architectural benchmark) · `Watch` (parity & feature-radar target)

---

## 1. Agentic CLI Harnesses, Toolkits, Skills & Prompt Frameworks

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `affaan-m/ECC` | MIT | Adapted | Host / Skills / Hooks | Canonical Everything Claude Code (`everything-claude-code` redirects here); strategic compaction, continuous learning, context modes, eval metrics, diff hygiene, package manager detection |
| `WorldFlowAI/everything-claude-code` | None (mirror) | Reference | Host / Skills / Hooks | Early Jan 2026 mirror analyzed 2026-12-27; track canonical `affaan-m/ECC` instead |
| `anthropics/claude-code` | Proprietary | Dependency | CLI Leg (`claude`) | Hooks, permissions, subagents, MCP support, slash commands, worktree mode |
| `anthropics/claude-agent-sdk-typescript` | MIT | Dependency | Adapter (`adapter-claude`) | Agent SDK streaming, tool approvals, session resume, permission callbacks |
| `openai/codex` | Apache-2.0 | Dependency | CLI Leg (`codex`) | Sandbox policies, approval modes, AGENTS.md conventions, non-interactive exec |
| `google-gemini/gemini-cli` | Apache-2.0 | Watch | CLI Leg / Routing | MCP integration, headless JSON output, context window management, memory files |
| `google-antigravity/antigravity-cli` | Proprietary | Dependency | CLI Leg (`antigravity`) | ACP protocol features, model aliases, agentic loop controls |
| `cursor/cursor` | Proprietary | Dependency | CLI Leg (`cursor`) | Worktrees, rules `.mdc`, permissions.json, auto-review, hooks |
| `sst/opencode` | MIT | Watch | CLI Leg (`opencode`) | Multi-provider terminal agent, LSP diagnostics, session sharing, ACP adapter |
| `Aider-AI/aider` | Apache-2.0 | Watch | CLI Leg (`aider`) / Repo Map | Tree-sitter repo maps, architect/editor split, auto-commit conventions, diff formats |
| `cline/cline` | Apache-2.0 | Watch | CLI Leg (`cline`) | Plan/Act split, checkpoints, browser use, human-in-the-loop diff approvals |
| `RooCodeInc/Roo-Code` | Apache-2.0 | Watch | Modes / Profiles | Custom agent modes (`code`, `architect`, `ask`, `debug`), boomerang tasks |
| `Kilo-Org/kilocode` | Apache-2.0 | Watch | Modes / Routing | Combined Cline/Roo workflows, cost-aware mode switching |
| `block/goose` | Apache-2.0 | Watch | CLI Leg / MCP | Extensible MCP recipes, sub-recipes, scheduled local agent runs |
| `continuedev/continue` | Apache-2.0 | Reference | Rules / Context | Rules discovery, context providers, multi-model config specs |
| `QwenLM/qwen-code` | Apache-2.0 | Watch | CLI Leg / Local | Local/Qwen-tuned coding agent prompts, tool-calling templates |
| `obra/superpowers` | MIT | Watch | Skills / Workflows | Spec → worktree → TDD → review skill pipeline, anti-slop discipline |
| `OthmanAdi/planning-with-files` | MIT | Watch | Memory / Checkpoints | File-backed planning & resume anchors preventing context rot |
| `wshobson/agents` | MIT | Reference | Bot Personas / Skills | Catalog of focused subagent roles and domain skills |
| `VoltAgent/awesome-claude-code-subagents` | MIT | Reference | Bot Personas | Subagent role prompts & specialization boundaries |
| `anthropics/skills` | Apache-2.0 | Watch | Skills Format | Canonical `SKILL.md` spec, progressive disclosure, bundled scripts |
| `VoltAgent/voltagent` | MIT | Watch | Agent Framework | Observability hooks, memory adapters, multi-agent pipelines |
| `badlogic/pi-mono` | MIT | Watch | Minimal Coding Agent | Tiny high-signal agent loop, low prompt overhead, fast tool dispatch |
| `charmbracelet/crush` | FSL-1.1-MIT | Reference | Terminal UX | Multi-provider coding TUI patterns and model switching ergonomics |
| `zed-industries/zed` | GPL-3.0 / Apache-2.0 | Reference | ACP / Editing | Agent Client Protocol integration, fast diff previews |
| `TabbyML/tabby` | Apache-2.0 | Reference | Self-Hosted Coding AI | Air-gapped repo indexing and local-first deployment UX |
| `All-Hands-AI/OpenHands` | MIT | Watch | Autonomous Coding | Sandboxed agent event stream, browser+terminal loop, issue resolver |
| `SWE-agent/SWE-agent` | MIT | Reference | Coding Harness | Agent-Computer Interface (ACI) design for file viewing/editing |
| `SWE-agent/mini-swe-agent` | MIT | Watch | Coding Harness | Minimal 100-line bash-first coding loop benchmark baseline |
| `Paul-Gauthier/aider-polyglot` | Apache-2.0 | Reference | Code Eval | Multi-language editing benchmark methodology |
| `plandex-ai/plandex` | AGPL-3.0 | Reference | Large-Task Planning | Cumulative diff sandboxes, rollback, large-repo context loading |
| `sourcegraph/cody-public-snapshot` | Apache-2.0 | Reference | Code Search | Repo context retrieval and citation patterns |

## 2. Phone Remotes, Multi-Device Sync, Blind Relays & E2EE

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `getpaseo/paseo` | Apache-2.0 | Watch | Phone Remote / Relay | Native mobile companion, daemon + encrypted relay, per-agent worktrees |
| `amantus-ai/vibetunnel` | MIT | Watch | Phone Remote | Zero-config browser terminal streaming, git follow mode, Tailscale ergonomics |
| `caiovicentino/opencode-remote` | AGPL-3.0 | Reference | Blind Relay | Reference-only sealed-frame relay architecture (clean-room in `blind-relay.ts`) |
| `slopus/happy` | MIT | Watch | Phone Remote / E2EE | Encrypted Claude Code / Codex mobile client, push approvals |
| `ishaquehassan/claude-remote-terminal` | MIT | Watch | Phone Remote (Android) | LAN auto-discovery, `/continue-remote` session handoff |
| `tailscale/tailscale` | BSD-3-Clause | Dependency | Remote Networking | Private mesh VPN, Serve/Funnel, peer discovery |
| `cloudflare/cloudflared` | Apache-2.0 | Dependency | Tunnel Rung | Zero-trust outbound tunnels, named tunnel health recovery |
| `syncthing/syncthing` | MPL-2.0 | Reference | Multi-Device Sync | Device-ID pairing, conflict-free LAN/relay sync, local discovery |
| `cryptography-cafe/spake2` | MIT | Reference | Pairing E2EE | PAKE pairing math for zero-trust QR/passcode exchange |
| `okdistribute/spake2-wasm` | MIT | Dependency | Pairing E2EE (Web) | Browser/PWA SPAKE2 WASM implementation |
| `flyfish233/spake2-java` | Apache-2.0 | Reference | Pairing E2EE (Android) | JVM/Android SPAKE2 compatibility |
| `signalapp/libsignal` | AGPL-3.0 | Reference | E2EE Reference | Double-ratchet & forward-secrecy threat-model lessons |
| `FiloSottile/age` | BSD-3-Clause | Reference | Key/Secret Storage | Simple modern encryption format for backups and secret bundles |
| `FiloSottile/mkcert` | BSD-3-Clause | Reference | Local HTTPS | Local dev TLS certificates for LAN PWA testing |
| `rustdesk/rustdesk` | AGPL-3.0 | Reference | Relay & Watchdog | Self-hosted relay/rendezvous ergonomics and unattended reconnect |
| `ntfy/ntfy` | Apache-2.0 / GPL-2.0 | Watch | Push Notifications | Self-hosted push delivery to Android without proprietary lock-in |
| `gotify/server` | MIT | Reference | Push Notifications | Lightweight self-hosted push queue for host/bot alerts |

## 3. Model Routing, Cost Optimization, Gateways & LLM Proxies

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `BerriAI/litellm` | MIT | Dependency | Pool Proxy | Virtual keys, provider normalization, fallback groups, spend ledger, pricing map |
| `lm-sys/RouteLLM` | Apache-2.0 | Adapted | Router Eval | Cost-quality threshold calibration (`router-eval.ts`) |
| `shravaniwaghmare73/llm-cost-gateway` | MIT | Adapted | Cascade Routing | First-class cascade verb recording every attempt (`route-cascade.ts`) |
| `WyattAu/model-router` | Apache-2.0 | Adapted | Circuit Breaker | Per-source circuit breaker & monthly budget guard (`source-breaker.ts`) |
| `maximhq/bifrost` | Apache-2.0 | Watch | High-Speed Gateway | Go-based low-overhead proxy, MCP gateway, semantic caching, failover |
| `Portkey-AI/gateway` | MIT | Watch | LLM Gateway | Retries, exponential backoff, conditional routing, guardrail plugins |
| `tensorzero/tensorzero` | Apache-2.0 | Reference | Routing / Feedback | Inference + observability + experimentation data model |
| `Helicone/helicone` | Apache-2.0 | Watch | Cost / Caching | Prompt caching telemetry, per-request cost attribution, rate limits |
| `songquanpeng/one-api` | MIT | Reference | Multi-Provider Pool | Token quota management, channel weighting, auto-disable on failure |
| `QuantumNous/new-api` | MIT | Watch | Multi-Provider Pool | Model mapping, pricing sync, retry/failover channel pools |
| `openrouterteam/openrouter-runner` | Apache-2.0 | Reference | Pool Provider | Privacy/ZDR filtering and provider routing preferences |
| `Kong/kong` | Apache-2.0 | Reference | AI Gateway | Token rate-limiting, prompt safety plugins, semantic routing |
| `envoyproxy/ai-gateway` | Apache-2.0 | Watch | AI Gateway | Multi-backend failover and unified provider routing specs |
| `vllm-project/semantic-router` | Apache-2.0 | Watch | Stage-1 Classifier | Fast intent/complexity routing before hitting expensive models |
| `NotDiamond/notdiamond` | Reference | Reference | Adaptive Routing | Arena-informed automatic model routing benchmarks |
| `katanemo/archgw` | Apache-2.0 | Watch | Prompt Router | Fast local routing & guardrail gateway for agents |
| `dottxt-ai/outlines` | Apache-2.0 | Reference | Structured Output | Grammar-constrained decoding for reliable triage JSON |
| `guidance-ai/guidance` | MIT | Reference | Structured Output | Regex/CFG-constrained prompt generation |

## 4. Local LLM Servers, Quant Fitting, Model Catalogs & Hardware Probes

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `ggerganov/llama.cpp` | MIT | Dependency | `llamacpp` Leg | `llama-server`, `--jinja`, Flash Attention, KV quant (`q8_0`), Vulkan/CUDA backends |
| `ollama/ollama` | MIT | Dependency | `ollama` Leg | Local daemon `/api/tags`, Modelfile presets, tool templates, memory eviction |
| `AlexsJones/llmfit` | MIT | Adapted | Local Fit (`local-fit.ts`) | Quant-to-VRAM fitting & MoE active-param bandwidth estimates |
| `Andyyyy64/whichllm` | MIT | Adapted | Local Score (`local-score.ts`) | Recency-aware local model ranking and rung admission |
| `benji0383/LLM-Manager` | MIT | Adapted | Engine Supervision | Multi-engine state machine & GPU monitor (`engine-supervisor.ts`) |
| `LostRuins/koboldcpp` | AGPL-3.0 | Reference | API Dialects | Four-dialect single-port reference note (`docs/features/adaptations.md`) |
| `Mozilla-Ocho/llamafile` | Apache-2.0 | Adapted | Packaging Note | Cosmopolitan APE single-file distribution trade-offs |
| `vllm-project/vllm` | Apache-2.0 | Watch | High-Throughput Local | PagedAttention, continuous batching, OpenAI tool-call parsers |
| `sgl-project/sglang` | Apache-2.0 | Watch | Structured Local | RadixAttention prefix caching, fast constrained decoding |
| `janhq/jan` | AGPL-3.0 | Reference | Desktop Local LLM | Hardware probe UX, model download manager, extension architecture |
| `turboderp-org/exllamav2` | MIT | Reference | Fast GPU Local | EXL2 quantization efficiency and single-GPU desktop decode speed |
| `ml-explore/mlx-lm` | MIT | Watch | Apple Silicon Local | Unified-memory local inference (future macOS leg) |
| `ikawrakow/ik_llama.cpp` | MIT | Watch | Quantization | High-efficiency IQ quants and hybrid CPU/GPU MoE offload |
| `unslothai/unsloth` | Apache-2.0 | Watch | GGUF Catalog | Dynamic quant quality fixes and updated chat templates |
| `huggingface/huggingface_hub` | Apache-2.0 | Watch | Model Installs | Resumable downloads, sha256 verification, GGUF metadata API |
| `ggml-org/ggml` | MIT | Dependency | Tensor Runtime | Vulkan/CUDA/ROCm backend fixes affecting RTX 4090 & portable GPUs |
| `NVIDIA/nvml` | Reference | Reference | VRAM Probe | Accurate GPU memory free/used queries across Windows/Linux |
| `ROCm/rocm-smi` | NCSA | Reference | AMD GPU Probe | Cross-vendor VRAM probing parity for non-NVIDIA hosts |
| `dylanaraps/neofetch` | MIT | Reference | Hardware Profiling | Cross-platform system inventory conventions |
| `seerge/g-helper` | MIT | Reference | Windows Hardware | Lightweight headless Windows daemon & GPU/power probing patterns |

## 5. Multi-Agent Orchestration, Worktrees, Swarms & Autonomous Loops

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `OrchestratorInc/agent-orchestrator` | Apache-2.0 | Adapted | Ledger Worktrees | Task → branch → worktree creation & cleanup (`ledger-worktree.ts`) |
| `smtg-ai/claude-squad` | AGPL-3.0 | Reference | Parallel Worktrees | Multi-agent workspace isolation & diff review UX (reference only) |
| `kbwo/ccmanager` | MIT | Watch | Worktree Supervision | tmux-free multi-agent session manager, idle/waiting state tracking |
| `steveyegge/beads` | MIT | Watch | Ledger / Memory | Git/DB-backed issue & task graph for persistent agent handoffs |
| `steveyegge/gastown` | MIT | Watch | Multi-Agent Teams | Role-based swarm coordination (mayor/worker/polecat) analogies for PM bots |
| `crewAIInc/crewAI` | MIT | Reference | Bot Roles | Role/goal/backstory delegation patterns and structured task outputs |
| `microsoft/autogen` | MIT | Reference | Multi-Agent Chat | Peer conversation termination rules and group-chat speaker selection |
| `langchain-ai/langgraph` | MIT | Watch | Stateful Loops | Checkpointed graphs, human-in-the-loop interrupts, resume semantics |
| `pydantic/pydantic-ai` | MIT | Watch | Typed Tools | Strict schema validation, dependency injection, durable retries |
| `openai/openai-agents-python` | MIT | Reference | Handoffs / Guardrails | Lightweight agent handoffs and input/output guardrails |
| `google/adk-python` | Apache-2.0 | Watch | Multi-Agent Routing | Hierarchical agent trees and structured event streaming |
| `mastra-ai/mastra` | Apache-2.0 | Watch | TS Agent Workflows | TypeScript-native workflows, memory, evals, suspend/resume |
| `run-llama/llama_index` | MIT | Reference | Agent Workflows | Event-driven workflow orchestration and citation pipelines |
| `camel-ai/camel` | Apache-2.0 | Reference | Multi-Agent Sim | Workforce coordination and peer verification patterns |
| `FoundationAgents/MetaGPT` | MIT | Reference | SOP Delegation | Structured artifact handoffs between PM / Architect / Engineer roles |
| `geekan/MetaGPT` | MIT | Reference | SOP Delegation | Alias for historical MetaGPT architecture notes |
| `snarktank/ralph` | MIT | Watch | Autonomous Loop | Fresh-context iteration loops driven by PRD checklists |
| `n8n-io/n8n` | Fair-code | Reference | Routines / Triggers | Visual trigger chaining, retry policies, webhook/cron UX |
| `triggerdotdev/trigger.dev` | Apache-2.0 | Watch | Durable Schedules | Resilient background task retries and run observability |

## 6. Guardrails, Sandboxing, Hooks, Permissions & Security Auditing

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `jpbaking/agent-guardrails` | 0BSD | Adapted | Branch Guard | Protected-branch push refusal (`branch-guard.ts`) |
| `sohrabTT/local-agent-guard` | MIT | Adapted | Arg Allowlist | Argument-level command matching (`arg-allowlist.ts`) |
| `meta-llama/PurpleLlama` | MIT | Watch | Runtime Firewall | LlamaFirewall (`PromptGuard 2`, `CodeShield`, alignment checks) |
| `NVIDIA/NeMo-Guardrails` | Apache-2.0 | Reference | Policy Rails | Declarative input/output/tool dialog rails |
| `guardrails-ai/guardrails` | Apache-2.0 | Reference | Schema Validators | Post-generation validator chains and corrective re-prompts |
| `protectai/llm-guard` | MIT | Watch | Prompt/Output Filter | Local PII redaction, secret scanning, indirect injection detectors |
| `gitleaks/gitleaks` | MIT | Watch | Secret Scanning | Regex/entropy rules for API keys, tokens, MCP configs |
| `trufflesecurity/trufflehog` | AGPL-3.0 | Reference | Secret Verification | Secret classification taxonomy (reference only) |
| `semgrep/semgrep` | LGPL-2.1 | Reference | SAST | Rule patterns for unsafe shell/SQL/HTML/JS generated by coding agents |
| `aquasecurity/trivy` | Apache-2.0 | Watch | Supply Chain | Dependency, container, and lockfile vulnerability scanning |
| `google/osv-scanner` | Apache-2.0 | Watch | Supply Chain | OSV database lockfile auditing for pnpm/cargo/uv/gradle |
| `ossf/scorecard` | Apache-2.0 | Watch | OpenSSF Hygiene | Automated repo security posture checks |
| `github/codeql-action` | MIT | Dependency | CI Security | Static analysis workflows across JS/TS/Rust/Kotlin/Python |
| `e2b-dev/e2b` | Apache-2.0 | Reference | Sandbox Runtime | Micro-VM ephemeral agent execution model |
| `firecracker-microvm/firecracker` | Apache-2.0 | Reference | Micro-VM Isolation | Lightweight sandbox architecture reference |
| `containers/bubblewrap` | LGPL-2.0 | Reference | Linux Sandbox | Unprivileged namespace sandboxing for Linux hosts |
| `OpenGuardrails/OpenGuardrails` | Apache-2.0 | Watch | Agent Policy Plane | Unified MCP/tool permission gateway concepts |
| `microsoft/presidio` | MIT | Watch | PII Redaction | Local redaction patterns for chat logs and failure bundles |
| `NVIDIA/garak` | Apache-2.0 | Watch | LLM Red-Teaming | Automated prompt-injection, leakage, and jailbreak probes |
| `Azure/PyRIT` | MIT | Watch | Red-Teaming | Multi-turn adaptive adversarial security testing |

## 7. Memory, Context Compression, RAG, Repo Maps & Knowledge Bases

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `akitaonrails/ai-memory` | MIT | Adapted | Bot Memory | Per-tier decay & extractive compression (`bot-memory.ts`) |
| `mem0ai/mem0` | Apache-2.0 | Watch | User/Bot Memory | Fact extraction, conflict resolution, deduplication, scoped memories |
| `letta-ai/letta` | Apache-2.0 | Watch | Stateful Memory | Core vs archival memory paging, self-editing agent memory blocks |
| `getzep/graphiti` | Apache-2.0 | Watch | Temporal Graph | Time-aware entity/fact validity windows (fixes stale-fact amnesia) |
| `getzep/zep` | Apache-2.0 | Reference | Memory Server | Session summarization and temporal retrieval architecture |
| `topoteretes/cognee` | Apache-2.0 | Watch | Knowledge Graph | Extract-Cognify-Load pipelines for docs and codebases |
| `basicmachines-co/basic-memory` | AGPL-3.0 | Reference | Plain-Text Memory | Transparent local Markdown memory graph via MCP (reference only) |
| `yamadashy/repomix` | MIT | Watch | Repo Packing | Token-counted repo digests, ignore rules, comment stripping |
| `tree-sitter/tree-sitter` | MIT | Watch | AST / Repo Maps | Structural symbol extraction for accurate compact repo maps |
| `microsoft/LLMLingua` | MIT | Reference | Prompt Compression | Perplexity-based token compression for huge tool outputs |
| `lancedb/lancedb` | Apache-2.0 | Watch | Local Vector Store | Embedded serverless disk-backed vector search (zero daemon) |
| `asg017/sqlite-vec` | MIT / Apache-2.0 | Watch | Local Vector Store | Single-file SQLite vector extension for KB & memory recall |
| `chroma-core/chroma` | Apache-2.0 | Reference | Vector DB | Hybrid metadata + semantic filtering ergonomics |
| `qdrant/qdrant` | Apache-2.0 | Reference | Vector DB | Quantized vector search & payload indexing patterns |
| `tobi/qmd` | MIT | Watch | Local Markdown Search | Hybrid BM25 + vector + rerank local notes search via MCP |
| `HKUDS/LightRAG` | MIT | Reference | Lightweight GraphRAG | Dual-level entity/theme retrieval without heavy infra |
| `microsoft/graphrag` | MIT | Reference | Global Summarization | Community summaries for cross-document synthesis |
| `infiniflow/ragflow` | Apache-2.0 | Reference | Document Chunking | Layout-aware PDF/DOCX/XLSX parsing & citation anchoring |

## 8. Generative UI, Rich Replies, Artifacts, Charts & Document Rendering

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `thesysdev/openui` | MIT | Dependency | OpenUI Island | Compact streaming OpenUI Lang, component library & prompt generator |
| `ag-ui-protocol/ag-ui` | MIT | Watch | Streaming Protocol | Event-based Agent-User Interaction transport standard |
| `a2ui-project/a2ui` | Apache-2.0 | Watch | Declarative UI | Cross-platform trusted native widget streaming spec |
| `vercel-labs/json-render` | Apache-2.0 | Watch | Streaming UI | JSONL patch-based UI catalog rendering |
| `CopilotKit/CopilotKit` | MIT | Watch | Generative UI UX | Shared agent state, HITL approval cards, generative widget patterns |
| `CopilotKit/OpenBot` | MIT | Adapted | Chat & Schedule Bots | Mid-turn steering, approval outcomes/standing rules, retry policy, routine checklists, Chief-of-Staff schedule & findings log (`openbot-*.ts`) |
| `opensandbox-group/OpenSandbox` | Apache-2.0 | Adapted | Sandbox Runtime | Unified lifecycle state machine, egress policy, execd HTTP client + local fallback (`opensandbox.ts`) |
| `colbymchenry/codegraph` | MIT | Adapted | Code Intelligence | Persistent hash-keyed code knowledge graph, freshness check, explore dedup (`codegraph.ts`) |
| `NousResearch/hermes-agent` | MIT | Adapted | Voice Chat Plugins | Live speech-to-speech engine plugins (`grok-live`, `gemini-live`, `gpt-live`, `elevenlabs-live`), auto order, delegation policy (`voice-live-plugins.ts`) |
| `assistant-ui/assistant-ui` | MIT | Watch | Chat UI Primitives | Thread ergonomics, tool-call cards, attachment/export affordances |
| `mermaid-js/mermaid` | MIT | Dependency | Diagrams | Safe SVG diagram rendering and new chart types |
| `KaTeX/KaTeX` | MIT | Reference | Math Rendering | Fast sandboxed math formatting inside chat replies |
| `markedjs/marked` | MIT | Dependency | Markdown | Fast secure markdown parsing paired with sanitization |
| `cure53/DOMPurify` | MPL-2.0 / Apache-2.0 | Dependency | XSS Defense | Strict HTML/SVG sanitization for rich agent replies |
| `apache/echarts` | Apache-2.0 | Reference | Data Visualization | Accessible responsive chart layouts & PNG/SVG export |
| `chartjs/Chart.js` | MIT | Reference | Data Visualization | Lightweight canvas chart rendering & export |
| `foliojs/pdfkit` | MIT | Dependency | Export (`render-pdf`) | Programmatic PDF generation with crisp layout |
| `exceljs/exceljs` | MIT | Dependency | Export (`render-xlsx`) | Formula-preserving Excel workbook read/write |
| `gitbrent/PptxGenJS` | MIT | Dependency | Export (`render-pptx`) | PowerPoint slide deck & chart export |
| `dolanmiu/docx` | MIT | Dependency | Export (`render-docx`) | Structured Word document generation |
| `mozilla/pdf.js` | Apache-2.0 | Reference | Document Viewer | Safe client-side PDF inspection & page rendering |

## 9. MCP Servers, Connectors, Personal Ops & Automations

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `modelcontextprotocol/servers` | MIT | Dependency | MCP Connectors | Reference filesystem, git, fetch, memory, and sqlite MCP servers |
| `modelcontextprotocol/inspector` | MIT | Dependency | MCP Debugging | Schema validation, interactive tool smoke-testing |
| `modelcontextprotocol/typescript-sdk` | MIT | Dependency | MCP Host / Bridge | Streamable HTTP, stdio transport, annotations, elicitation |
| `modelcontextprotocol/ext-apps` | MIT | Watch | MCP Apps UI | Interactive HTML/iframe widget protocol for MCP tool outputs |
| `jlowin/fastmcp` | Apache-2.0 | Watch | Custom MCP | High-velocity MCP server composition and auth patterns |
| `microsoft/playwright-mcp` | Apache-2.0 | Watch | Browser Verification | Accessibility-tree browser control for live UI verification |
| `browser-use/browser-use` | MIT | Watch | Browser Agent | Resilient DOM/vision action loops for web tasks |
| `github/github-mcp-server` | MIT | Watch | GitHub Connector | Pinned Docker MCP for issues, PRs, Actions logs, releases |
| `obsidianmd/obsidian-releases` | Proprietary | Reference | Knowledge Sync | Local Markdown vault integration patterns |
| `thunderbird/thunderbird-desktop` | MPL-2.0 | Reference | Mail / Calendar | Local mbox/SQLite/CalDAV integration conventions |
| `googleapis/google-api-nodejs-client` | Apache-2.0 | Reference | Google Ops (`BL-1`) | Gmail/Calendar/Drive OAuth connector reference |
| `slackapi/node-slack-sdk` | MIT | Reference | Slack Ops (`BL-2`) | Socket Mode / webhook event handling |
| `linear/linear` | Reference | Reference | Issue Connector | GraphQL issue/project sync conventions |
| `makenotion/notion-sdk-js` | MIT | Reference | Notion Connector | Page/database block sync & search pagination |
| `puppeteer/puppeteer` | Apache-2.0 | Dependency | Verify UI / Capture | Headless screenshot & DOM verification fallback |
| `firecrawl/firecrawl` | AGPL-3.0 | Reference | Web Extraction | Clean Markdown scraping & crawl pipelines (reference only) |
| `unclecode/crawl4ai` | Apache-2.0 | Watch | Web Extraction | Local LLM-friendly Markdown extraction for research bots |

## 10. Local Image, Video, TTS & STT Generation

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `comfyanonymous/ComfyUI` | GPL-3.0 | Dependency | `comfyui` Leg | Node workflows, `/free` VRAM release, Flux/Wan/LTX pipelines |
| `invoke-ai/InvokeAI` | Apache-2.0 | Reference | Image Studio UX | Unified canvas, gallery, model manager, prompt history UX |
| `lllyasviel/stable-diffusion-webui-forge` | GPL-3.0 | Reference | VRAM Optimization | Memory management and quantization tricks for 24 GB GPUs |
| `black-forest-labs/flux` | Apache-2.0 / Non-comm | Watch | Image Models | Open-weights image quality & distilled fast inference |
| `Wan-Video/Wan2.1` | Apache-2.0 | Watch | Video Generation | Local T2V/I2V workflows supported inside ComfyUI |
| `Wan-Video/Wan2.2` | Apache-2.0 | Watch | Video Generation | MoE local video generation checkpoints & VRAM tiers |
| `Lightricks/LTX-Video` | Apache-2.0 | Watch | Fast Video Gen | Rapid local text/image-to-video synthesis |
| `hexgrad/kokoro` | Apache-2.0 | Dependency | `audio` Leg (TTS) | Lightweight 82M high-naturalness local TTS voices |
| `thewh1teagle/kokoro-onnx` | MIT | Dependency | `audio` Leg (TTS) | Cross-platform ONNX runtime wrapper for Kokoro |
| `rhasspy/piper` | MIT | Watch | Fast Local TTS | Ultra-low-latency CPU fallback voices |
| `ggerganov/whisper.cpp` | MIT | Watch | Local STT | Zero-Python fast local voice transcription |
| `SYSTRAN/faster-whisper` | MIT | Watch | Local STT | CTranslate2 4x faster local Whisper transcription |
| `k2-fsa/sherpa-onnx` | Apache-2.0 | Watch | Streaming STT | Offline cross-platform ONNX runtime for streaming Zipformer, Moonshine, Parakeet & SenseVoice with built-in WebSocket server |
| `moonshine-ai/moonshine` | MIT (streaming) | Watch | Streaming STT | Ultra-low-latency CPU-friendly streaming STT built for edge/desktop without Whisper's 30s chunk padding (note: legacy non-streaming non-English weights use Community Licence) |
| `cjpais/Handy` | MIT | Watch | Desktop Dictation | Tauri 2 + Rust push-to-talk dictation architecture using Silero VAD, `transcribe-rs`/`transcribe.cpp` (Whisper, Parakeet, Moonshine) & hardware accel |
| `KoljaB/RealtimeSTT` | Apache-2.0 | Watch | Streaming STT | Dual-path live preview + accurate final pass with Silero/WebRTC VAD and tail-anchored live-flush |
| `QuentinFuxa/WhisperLiveKit` | MIT | Watch | Streaming STT | WebSocket streaming server built on LocalAgreement-2 stabilization (`ufal/whisper_streaming`) |
| `ufal/whisper_streaming` | MIT | Watch | Streaming STT | LocalAgreement policy for flicker-free incremental prefix commits from chunked ASR |
| `snakers4/silero-vad` | MIT | Watch | VAD | Lightweight single-thread CPU Voice Activity Detection model for pause/end-of-speech gating |
| `ricky0123/vad` | ISC | Watch | VAD (Web) | Browser `@ricky0123/vad-web` ONNX Runtime Web wrapper around Silero VAD |
| `speaches-ai/speaches` | MIT | Watch | Speech Server | OpenAI-compatible realtime WebSocket/HTTP streaming STT + TTS server (replaces archived `fedirz/faster-whisper-server`) |
| `kyutai-labs/moshi` | Apache-2.0 / CC-BY-4.0 | Watch | Semantic VAD / STT | ~160-200ms streaming architecture and semantic end-of-speech probability reference |
| `OpenWhispr/openwhispr` | MIT | Watch | Desktop Dictation | Cross-platform Parakeet + Whisper desktop dictation UX and model picker |
| `braden-w/whispering` | MIT | Watch | Desktop Dictation | Local/cloud push-to-talk dictation workflow and post-processing hooks |
| `resemble-ai/chatterbox` | MIT | Watch | Expressive TTS | Open-weights voice cloning & prosody controls |
| `SWivid/F5-TTS` | MIT | Reference | Zero-Shot TTS | Flow-matching natural TTS reference |
| `kohya-ss/sd-scripts` | Apache-2.0 | Reference | LoRA / Training | Model metadata, LoRA tagging, safetensors inspection |
| `FFmpeg/FFmpeg` | LGPL-2.1 / GPL-2.0 | Dependency | Media Transcode | Audio/video conversion, thumbnails, frame extraction |

## 11. Desktop, Mobile, PWA, Notifications & Cross-Platform Shell

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `tauri-apps/tauri` | Apache-2.0 / MIT | Dependency | Desktop Shell | Windows/Linux tray, updater, CSP, single-instance, WebView2 (watching `2.14.x`) |
| `tauri-apps/plugins-workspace` | Apache-2.0 / MIT | Dependency | Desktop Plugins | Dialog/folder picker, notification, shell, autostart, window-state |
| `ionic-team/capacitor` | MIT | Dependency | Android Shell | Native bridge, background/share intents, safe-area insets, APK build |
| `vitejs/vite` | MIT | Dependency | Build Tool | Fast bundling, PWA integration, asset hashing |
| `GoogleChrome/workbox` | MIT | Reference | Service Worker | Offline-first caching strategies, atomic SW updates |
| `GoogleChrome/modern-web-guidance` | Apache-2.0 | Reference | Mobile/PWA UX | Viewport, accessibility, `content-visibility: auto`, touch targets |
| `microsoft/winget-pkgs` | MIT | Dependency | Windows Dist | Winget manifest validation & upgrade cadence |
| `wixtoolset/wix` | MS-RL | Dependency | MSI Packaging | Reproducible Windows MSI installers |
| `nsis-dev/nsis` | Zlib | Dependency | NSIS Packaging | Lightweight Windows setup executables |
| `signpath/signpath-action` | MIT | Watch | Windows Signing | OSS code-signing automation & verification |
| `android/compose-samples` | Apache-2.0 | Reference | Android Parity | Edge-to-edge, Android 17/18 intent/background rules |
| `casey/just` | CC0-1.0 | Dependency | Task Runner | Cross-platform task definitions |
| `pnpm/pnpm` | MIT | Dependency | Package Manager | Workspace hygiene, frozen lockfiles, fast installs |
| `astral-sh/uv` | Apache-2.0 / MIT | Dependency | Python Tooling | Fast reproducible Python gate & adapter envs |
| `node-cron/node-cron` | ISC | Reference | Scheduler | Cron parsing, timezone handling, DST edge cases |
| `chalk/chalk` | MIT | Dependency | CLI Output | Terminal formatting conventions |

## 12. Eval Harnesses, Benchmarks, Red-Teaming & Observability

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `promptfoo/promptfoo` | MIT | Watch | Prompt/Agent Eval | YAML regression suites, matrix comparisons, red-teaming plugins |
| `UKGovernmentBEIS/inspect_ai` | MIT | Watch | Agent Eval | Sandboxed tool-using agent trajectories, reproducible scorers |
| `confident-ai/deepeval` | Apache-2.0 | Watch | Unit Eval | G-Eval, hallucination, tool-correctness, faithfulness metrics |
| `EleutherAI/lm-evaluation-harness` | MIT | Reference | Model Benchmark | Standard base/local model accuracy benchmarks |
| `explodinggradients/ragas` | Apache-2.0 | Watch | RAG / KB Eval | Retrieval precision/recall & grounded-citation metrics |
| `SWE-bench/SWE-bench` | MIT | Reference | Coding Benchmark | Issue-to-PR end-to-end grading methodology |
| `LiveCodeBench/LiveCodeBench` | MIT | Reference | Coding Benchmark | Contamination-free code generation tasks |
| `gorilla-llm/berkeley-function-call-leaderboard` | Apache-2.0 | Watch | Tool-Call Eval | BFCL schemas & multi-turn tool-calling failure taxonomy |
| `sierra-research/tau-bench` | MIT | Reference | Agent Reliability | `pass^k` consistency benchmark across repeated runs |
| `langfuse/langfuse` | MIT | Watch | Observability | Prompt versioning, cost attribution, trace trees, eval datasets |
| `Arize-ai/phoenix` | Elastic-2.0 | Reference | Tracing / Eval | OpenTelemetry-native local trace viewer and span evals |
| `open-telemetry/semantic-conventions` | Apache-2.0 | Watch | Telemetry Schema | GenAI OTel span names for token/cost/tool tracing |
| `braintrustdata/autoevals` | MIT | Watch | Scorers | Lightweight deterministic & LLM-judge eval scorers |
| `openai/evals` | MIT | Reference | Eval Taxonomy | Simple graded dataset formats & pass/fail reporters |
| `artificial-analysis/aa-benchmark` | Reference | Reference | Ladder Source | Note: AA API/snapshot drives Iris Pareto frontier & tier pricing |
| `vitest-dev/vitest` | MIT | Dependency | Test Runner | Fast unit/integration tests and watch mode |
| `microsoft/playwright` | Apache-2.0 | Watch | E2E Testing | Visual regression & cross-browser PWA smoke checks |
| `Kotlin/kotlinx-kover` | Apache-2.0 | Dependency | Android Coverage | Coverage gates for Kotlin modules |

## 13. Curated Awesome Lists & Ecosystem Trackers

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `subinium/awesome-claude-code` | MIT | Watch | Ecosystem Radar | High-star curated Claude Code / Codex tools, hooks, and MCPs |
| `jqueryscript/awesome-claude-code` | MIT | Watch | Ecosystem Radar | Weekly discoveries of subagents, hooks, and workflow hacks |
| `ccplugins/awesome-claude-code-plugins` | MIT | Watch | Plugin Radar | Slash-command and hook plugin patterns |
| `collabnix/awesome-ai-coding-agents` | MIT | Watch | CLI Leg Radar | Emerging CLI coding agents worth adding as Iris legs |
| `ai-for-developers/awesome-ai-coding-tools` | MIT | Watch | Tooling Radar | Code review, security, and agent debugging utilities |
| `punkpeye/awesome-mcp-servers` | MIT | Watch | Connector Radar | New high-value local/FOSS MCP servers |
| `e2b-dev/awesome-ai-agents` | MIT | Reference | Agent Radar | Broad directory of autonomous agent frameworks |
| `kyrolabs/awesome-agents` | MIT | Reference | Agent Radar | Multi-agent research and memory tools |
| `Shubhamsaboo/awesome-llm-apps` | Apache-2.0 | Reference | Bot Recipes | Practical RAG, personal-ops, and multi-agent recipes |
| `Hannibal046/Awesome-LLM` | Reference | Reference | Model Radar | Major open-weights & quantization milestones |

## 14. Sibling Edward Repositories & Template Skeleton

| Repo | Licence | Status | Iris Area | What to watch / steal |
| --- | --- | --- | --- | --- |
| `edwardlthompson/iris` | MIT | Dependency | Self | This repository — version/release parity, docs, security alerts |
| `edwardlthompson/agent-project-bootstrap` | MIT | Dependency | Template / Gates | Upstream hygiene skeleton, gates, multi-agent adapters, `verify.sh` |
| `edwardlthompson/OpenShouter` | MIT | Watch | Sibling Project | Shared Android/desktop/notification conventions |
| `edwardlthompson/point-and-shoot` | MIT | Watch | Sibling Project | FOSS Android camera app tracked by News Bot |
| `edwardlthompson/aetherfeed` | MIT | Watch | Sibling Project | Tauri + Android LAN pairing & sync lessons shared with Iris |
| `edwardlthompson/continuum-calendar` | MIT | Watch | Sibling Project | Versioning, Windows/Android installer naming, release automation |

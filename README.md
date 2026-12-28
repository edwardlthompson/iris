![Iris: find the best AI model for your money, on a rainbow chart](branding/assets/social-preview.svg)

# Iris

![MIT](https://img.shields.io/badge/license-MIT-2ea043?style=flat-square)
![Template](https://img.shields.io/badge/template-1.13.2-0969da?style=flat-square)
![FOSS](https://img.shields.io/badge/FOSS-no_tracking-656d76?style=flat-square)
[![CI](https://img.shields.io/github/actions/workflow/status/edwardlthompson/iris/ci.yml?style=flat-square&label=CI)](https://github.com/edwardlthompson/iris/actions/workflows/ci.yml)
[![Pages demo](https://img.shields.io/badge/Pages-demo-0969da?style=flat-square)](https://edwardlthompson.github.io/iris/)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/edwardlthompson/iris/badge)](https://securityscorecards.dev/viewer/?uri=github.com/edwardlthompson/iris)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/14564/badge)](https://www.bestpractices.dev/projects/14564)
![AGENT](https://img.shields.io/badge/AGENT-2ea043?style=flat-square)
![HUMAN](https://img.shields.io/badge/HUMAN-0969da?style=flat-square)
![ADB](https://img.shields.io/badge/ADB-bf8700?style=flat-square)
![AUTO](https://img.shields.io/badge/AUTO-656d76?style=flat-square)
![web](https://img.shields.io/badge/web-stack-646cff?style=flat-square)
![python](https://img.shields.io/badge/python-stack-3776AB?style=flat-square)
![android](https://img.shields.io/badge/android-stack-3DDC84?style=flat-square)

## Pitch

**Self-hosted phone remote for coding agents — evolved into your relentless, pocket-sized AI engineering team.** The host runs silently on your computer. The Android app, the PWA, and the native Windows desktop app are the screens you use: pocket your phone, walk out the door, and let Iris keep driving your codebase, coordinating your automated bots, rendering live charts, and running your local creative studio.

Iris started as a way to send a prompt from your couch without sitting at your desk. Today it is a **full multi-agent command center**: Stage 1 automatically spots complex or cross-app prompts and spins up Project Manager orchestration on demand, routes every turn across CLI legs, your credit pool, and local `llama.cpp` with manual source ordering and unified quota/billing failover, streams every repo and bot event into a unified Activity Feed, renders interactive cards and dark-mode charts you can export to **PNG, SVG, PDF, PowerPoint, or Excel** in one tap, supports live voice-chat model plugins, remembers who you are in an AES-256-GCM encrypted local profile, and fires confetti when a release ships.

Iris has no account of its own and no hosted backend. It contacts GitHub only for app update checks, opt-in release watches, and your secret tunnel gist; bot connectors reach mail, calendars, and GitHub strictly with credentials on your own machine; Cloudflare is contacted only while you opt into the remote tunnel.

## Why Iris Feels Magic

- **Pocket-First, Always-On Android & Desktop Link:** Walk away from your desk and switch from Wi-Fi to cellular without dropping a turn. Iris's native Android foreground service and Windows watchdog task keep an authenticated, end-to-end encrypted WebSocket alive, wake cleanly from Doze, reconnect automatically after restarts or updates, and fire high-priority turn notifications (sound + vibration, even while the app is open) the moment a run finishes.
- **Automatic Stage 1 Project Manager (`PM: Auto`):** Stop guessing whether to delegate. Just type what you want: small fixes and questions stay fast in direct Coding chat, while sprawling cross-app requests, overhauls, or recurring patrols automatically engage Project Manager mode (`Auto` / `On` / `Off` toggle in Coding Setup). One-off big jobs use temporary helpers; ongoing ownership proposes disabled **Team Ledger** workers + routines that never activate until you tap **Keep**.
- **Relentless Autonomous Execution:** Tired of agents stopping halfway to ask *"Should I update the version or run the tests?"* Iris's continuation guard across both the LiteLLM/Venice pool and CLI legs (`Claude Code`, `Cursor`, `Antigravity`, `Grok Build`) refuses to bail out on routine engineering calls — it resolves failing tests, fixes broken callers, and finishes what you asked end-to-end.
- **Rich Interactive Replies & One-Tap Export:** **OpenUI** is on by default for every bot (opt out anytime in bot settings) for crisp cards, tables, SVG bar charts, task lists, forms, and action buttons — with mandatory Markdown fallback. Whenever a bot replies with a chart, table, or OpenUI card, an inline **Save / Export** bar appears right beneath it: export directly to **PNG, SVG, PDF, PPTX, Excel (`.xlsx`), or CSV** with auto-derived titles and second-accurate timestamps (`YYYY-MM-DD_HH-MM-SS`) through native Android and Win32 Save dialogs.
- **Seamless Multi-Repo & Remote Repo Creation:** Switch between dozens of local repos on your PC with isolated per-repo chat histories (picking up the last thread for that repo, or starting fresh if none exist). Spot a GitHub repo that isn't cloned yet? **Tap to clone & switch.** Starting something brand new from your phone? **Create & Clone** spins up the GitHub repo, initializes it in `~/Documents/GitHub`, and locks Iris right onto it.
- **Personality Mirroring & Encrypted Local Profile:** Under **Settings → Agents → My Profile**, Iris learns your goals, daily context, repeated workflows, and communication vibe — encrypted locally with AES-256-GCM and shared across every code, chat, and schedule bot. Pick **Professional**, **Mirror Me** (matches your warmth, directness, or bossy/subordinate dynamic), or **Unfiltered / Banter**, and forget or reset any detail in one tap.
- **Earned Micro-Celebrations:** Enable **Release Watch** (on by default) and every time one of your repos ships a new GitHub release, Iris fires a fullscreen **Confetti Cannon + Web Audio Cheer** across your devices.

## Recommended Setup: One Credit Pool, Maximum Models

Iris works best with **Venice + LiteLLM + OpenCode**.

- **One place to buy credits (Venice)** gives you the frontier models that power Claude Code, Cursor, and more, **plus** the strongest coding/agentic models (DeepSeek, Qwen, GLM, Kimi, MiniMax).
- **LiteLLM** tracks every dollar locally with **0% gateway fee**, powering Iris's usage dial, soft-throttle caps, and per-bot budgets with real numbers.
- **OpenCode** delivers a high-quality agent experience without locking you into a single lab.
- **Daily LLMBenchmark.ai rankings** keep the in-app **75-model Model Ladder** and automatic fallback routing up to date — if a leg runs out of quota or errors out, Iris automatically promotes the next funded rung.
- **Manual source order** lets you toggle **Auto** / **Manual** inside **Spending**, sequence connected CLI legs, pool model vendors (e.g. Google/Gemini before Claude), the remaining pool, and local models inside your enabled price tiers via 44 px arrows or touch drag, preview first choices per tier, sort usage dials by the **Ladder**, view **My order** on the ladder page with matching PNG export, and switch tabs cleanly on narrow phones with compact emoji tabs (`💻 📁 🤖 🖼️ 🎵 🔔`).

**[Get started in a few clicks →](docs/features/venice-featured-path.md)**

*(Optional: Venice offers a [Referral Program](https://veniceaihelp.zendesk.com/hc/en-gb/articles/4530102972447-Venice-Referral-Program-How-does-it-work) for bonus Pro credits — clearly labeled and never required. Direct CLI legs — Claude Code, Cursor, Antigravity, Grok Build, and local Ollama — remain first-class.)*

## Features: Everything Included

- **Live Streaming & Category Filters:** Streams thinking, tool calls, diffs, and results to your phone/desktop in real time, with a jump-to-end control, settled turn summaries, and collapsible **Coding Skills** to keep mobile setup clean.
- **Cross-Device Limits Sync:** Adjust your **turn cap per chat** and **per-turn budget guardrail** once and watch it sync instantly across your phone, tablet, and desktop via `~/.iris/ui-settings.json`.
- **Safety Ladder Your Way:** Choose **Turbo (YOLO)**, **Auto**, **Ask**, or **Ultra safe** per surface — or let bots self-permit the tools and skills they need to finish your request.
- **Slash Commands & Live Preview:** Expands repo `.claude/commands` and skills right from the composer with an in-app Glossary.
- **Bots, Schedules, Routines & 16-Step Research:** Run owner-only chat bots (isolated from coding prompt-shaping so questions like *"build a chart"* never trigger repo test runs) and scheduled bots (like Argus Report or News Bot) with **16 tool steps**, persistent per-bot memory, cron/interval routines, natural-language schedule creation, unread filters, auto-naming, and mobile-safe scrollable settings.
- **Bot-Team Ledger & Project Manager Bots:** Mark any multi-repo bot as a **Project Manager (orchestrator)** to unlock all 6 ledger tools (`ledger_list`, `ledger_audit`, `ledger_save`, `delegate_run`, `delegate_now`, `review_worker`), audit orphan schedules/routines live in **Bots → ⚙ → Team Ledger** with **Keep / Pause / Delete** controls, and enforce Zod-validated monthly spend caps (`held by budget` + `Raise`).
- **Unified Activity Feed & Cross-Bot Awareness:** Dedicated sixth **Feed** tab backed by append-only `~/.iris/feed/<yyyy-mm>.jsonl`, unifying code, bot, routine, media, and approval events with cursor paging, repo visibility filtering, trust marks (`[bot]`, `[owner]`, `[web]`, `[system]`), mute toggles, noise budgets, and read-only `<activity_feed>` awareness across bots without cross-repo edits.
- **Bot Steering, Chief-of-Staff Digest & Live Voice Plugins:** Steer active bot turns mid-flight, inspect the **Chief of Staff digest** from the Bots menu, and pick live voice-chat model plugins (`grok-live`, `gemini-live`, `gpt-live`, opt-in `elevenlabs-live`, `auto`, or `chained`) without exposing keys.
- **OpenUI Rich Islands (On by Default, Opt-Out per Bot):** Offline-vendored `@openuidev/browser-bundle@0.2.4` (MIT) paired with a safe 8-component HTML/SVG renderer (`Card`, `Text`, `Table`, `BarChart`, `TaskList`, `Button`, `Form`, `CodeBlock`), mandatory Markdown fallback, and 6-verb action dispatch.
- **One-Tap Dark-Mode Chart & Table Export (Desktop + Android):** Inline **Save / Export** pills beneath charts, tables, and OpenUI replies generate high-contrast dark-theme (`#0b1020`) **PNG, SVG, PDF, PPTX, Excel (`.xlsx`), and CSV** (plus DOCX/HTML from the Artifact Pane), embedding real rasterized chart images in PDF/PPTX/XLSX, auto-naming files from the rendered title with `-YYYY-MM-DD_HH-MM-SS`, and opening native Win32 (`GetSaveFileNameW`) and Android (`ACTION_CREATE_DOCUMENT`) Save dialogs with zero `TransactionTooLargeException` crashes.
- **OpenSandbox, CodeGraph & Replit Handoff:** Optional lifecycle/egress-guarded **OpenSandbox** client (blocking private/IPv6/IMDSv2 metadata endpoints) with automatic local OS sandbox fallback, persistent hash-keyed **CodeGraph** (`imports`/`calls`/`extends`, callers/callees, impact radius), and honest **Replit Free Mode** workspace-handoff tracking in Legs.
- **Zero-OAuth Local Connectors:** Search Thunderbird mail, read calendars (Google Calendar + Continuum `.ics`), and inspect GitHub PRs/issues via `gh` — credentials stay on your PC.
- **Media & Audio Studio:** Generate images and video via local **ComfyUI** (launched silently on Windows with `pythonw.exe` + auto-reconnect watchdog and VRAM probe) or cloud engines, plus generative **Audio** (music & speech TTS) and Windows desktop dictation.
- **Live UI OTA Sync & Updates:** Desktop and USB-connected Android load live UI updates immediately, while signed GitHub releases deliver in-app updates with one tap.
- **Local model list, with installs & auto-ranking:** every open-weight model Artificial Analysis has scored that has public weights on Hugging Face, displayed in aligned metric columns (`AA`, `Coding`, `HF Score`, `Est`, `VRAM`, `Disk`, `Status`) with `HF Score` sorting, `Installed ✓` badges, and `Uninstall`. Newly installed local models automatically rank into the Routing Ladder by AA score.
- **`llama.cpp (local)` leg (single-model, `$0`):** supervises a local `llama-server` (`-fa on --jinja -ngl 99`, `q8_0` KV cache, default 32k context / `:8080`, Disconnect button) with a pinned, SHA-256-verified **Muse Glimmer 1.5 30B** (`Q4_K_M`, Apache 2.0) catalog entry and quant-to-VRAM fit guard (`llmfit` compute-capability floor + multi-GPU pooling) so it never collides with ComfyUI.
- **Unified Cross-Leg Quota, Token & Billing Failover:** One shared classifier across coding, CLI, ACP (`-32003`), pool, and bot fallback paths recognizes out-of-tokens, rate limits (`429`/`529`), quota notices, and subscription/non-payment refusals (`402`, past-due/ended plans, `Arrearage`, `credit balance is too low`), holds the exhausted leg/group cleanly, and moves on to the next funded source.
- **Security & Parity Stack:** `LlamaFirewall` prompt/tool/code checks, Shannon-entropy & PII/URL-query redaction, per-source circuit breakers & monthly caps, memory decay with extractive compression, strict arg-level command allowlist, protected-branch push guards, `ECC` parity (strategic compaction, context modes, `pass@k`), and a **244-repo [`docs/INSPIRATION.md`](docs/INSPIRATION.md)** registry scanned by News Bot.
- **Co-authored commits:** every commit Iris makes ends with a `Co-Authored-By: Iris` line, and the phone shows the Iris logo beside it after a commit.
- **Steadier CLI readiness:** a slow readiness check keeps its last real reading for 30 minutes, so a timed-out probe no longer switches a leg off.
- **Guardian guards:** Iris checks the shell, write and delete calls a model makes before they run, and stops a check that keeps failing the same way.

## Compare: Where Iris Stands Today

Iris has grown beyond a simple SSH/remote-control wrapper into a unified, self-hosted agent platform:

| Capability | **Iris** | **Desktop-Only CLIs** *(Claude Code / Cursor / Codex)* | **Self-Hosted Bot Frameworks** *(OpenClaw / n8n)* | **Cloud Coding Agents** *(Copilot Workspace / Devin)* | **SSH / Termux Remotes** |
| --- | --- | --- | --- | --- | --- |
| **Native Android + Desktop + PWA** | Yes (always-on foreground link + heads-up turn alerts) | Desktop IDE/terminal only | Chat apps / web UI only | Web only | Raw terminal on tiny screen |
| **Multi-Leg Benchmark Routing & Auto-Fallback** | Yes (75-model ladder + Venice/LiteLLM + CLI legs + Ollama) | Single vendor / manual switch | Manual workflow wiring | Locked to vendor cloud | Manual CLI per session |
| **Relentless Self-Healing Completion** | Yes (auto-nudges past test/config stops across pool & CLI) | Varies; often pauses on routine choices | Fixed DAG steps | Cloud sandbox only | Manual |
| **Multi-Repo Switch, Clone & Remote Repo Create** | Yes (local scan + 1-tap GitHub clone + remote `gh repo create`) | Open folder on PC | Repo-agnostic | Cloud repo only | Manual `git` commands |
| **Encrypted Local Personalization & Mirroring** | Yes (AES-256-GCM shared profile + style mirroring) | Static `CLAUDE.md` / rules | Stateless or plaintext | Vendor-hosted memory | None |
| **Scheduled Bots + Local Mail/Calendar Connectors** | Yes (Personal Assistant, Argus, Thunderbird, `.ics`, `gh`) | Manual prompts | Strong workflows, weak coding IDE | No local PC mail/calendar | Cron scripts only |
| **Local GPU Media Studio (ComfyUI) + Audio** | Yes (silent ComfyUI watchdog + cloud image/video/audio) | None | Separate nodes | None | None |
| **Unified Activity Feed + Team Ledger + Auto-PM** | Yes (`PM: Auto`, 6 ledger tools, live audit table, 6th Feed tab) | Single-agent sessions only | Manual workflows | Vendor dashboard | None |
| **Interactive Charts/Tables + 1-Tap Office Export** | Yes (OpenUI + inline SVG → PNG/SVG/PDF/PPTX/XLSX/CSV) | Plain Markdown / terminal | Manual plugins | Web preview only | Plain text |
| **Account / Cloud Lock-In** | **None** (100% self-hosted, MIT, zero telemetry) | Vendor accounts | Self-hosted | SaaS subscription + cloud | None |

Detailed feature-by-feature comparisons with similar remotes live in [Appendix E of the product work order](docs/PRODUCT_WORK_ORDER.md#appendix-e--competitive-ledger).

## Legs

| Leg | How Iris runs it | Phone approvals |
| --- | --- | --- |
| Claude Code | `claude -p`, as a child process, with no window (run-limit timeout reporting & CI polling guard) | None. It runs without phone approvals |
| Cursor | `agent acp`, Cursor's own CLI, with no window | Turbo, Auto, Ask, Ultra safe |
| Antigravity | `agy acp`, with no window | Turbo, Auto, Ask, Ultra safe |
| Grok Build | `grok agent stdio`, with no window | Turbo, Auto, Ask, Ultra safe |
| OpenCode / Gemini CLI / Goose / Qwen Code | ACP stdio (`opencode acp`, `gemini --acp`, `goose acp`, `qwen --acp`) | Turbo, Auto, Ask, Ultra safe |
| `llama.cpp (local)` | Supervised `llama-server` (`:8080`, single model, `$0`) with VRAM contention guard | Iris pool tool guards |
| Ollama (Local) | Local `ollama` HTTP API (`:11434`, kept online even when empty) | Iris pool tool guards |
| Replit (Free Mode) | Workspace handoff & cooldown tracker (`headless: false`) | Owner-driven in Replit |
| Codex | Setup only: the host lists it and asks for its credentials. It runs no prompts yet | None |

**Approval levels** (Cursor, Antigravity and Grok Build):

- **Turbo (YOLO)** runs everything without asking.
- **Auto** runs reads, searches, thinking and edits. It asks about commands, network, delete, move and other tools.
- **Ask** (the default) runs reads, searches and thinking. It asks about edits, commands, network, delete, move and other tools.
- **Ultra safe** asks about every tool request, reads included.

On Cursor, Ask and Ultra safe run in the CLI's Ask mode, which refuses edits and commands. On Antigravity they run in Plan mode, which refuses edits. Shell commands still reach the phone there.

A turn with no output for five minutes is stopped. The timer pauses while a permission request waits for the phone.

**Stop** ends a run. The CLI gets a cancel, and the process tree is killed after a five-second grace.

A leg that reports a plan or rate limit is parked until the limit clears, and Iris says when it will try again.

## How it fits

```mermaid
flowchart LR
  Phone["Android app, Desktop app, or PWA"] -->|LAN or sealed tunnel| Host["Iris host on your PC"]
  Host --> Profile["Encrypted User Profile & Repo Chat State"]
  Host --> Router["Stage 1 Auto-PM + 75-Model Benchmark Ladder"]
  Router --> Legs["Claude Code, Cursor, Antigravity, Grok Build"]
  Router --> Pool["Venice / LiteLLM / OpenCode / Ollama"]
  Host --> Bots["PM & Worker Bots + Team Ledger + Local Connectors"]
  Host --> Feed["Unified Activity Feed & OpenUI Export Studio"]
  Host --> Media["Silent ComfyUI + Cloud Media & Audio"]
```

A prompt goes from your phone or desktop app to the host on your PC, gets enriched with your encrypted local profile and per-repo chat state, and routes to the best funded leg or bot — with zero cloud lock-in.

## What this is not

- **Not a hosted service.** Iris has no account and no backend of its own. It runs on your PC, and it stops when your PC is off.
- **Not a model.** It brings no model of its own. Replies come from the CLI legs you install (Claude Code, Cursor, Antigravity, Grok Build), your credit pool, or local models.
- **Not unattended by default.** Only Claude Code runs with no phone approvals. Cursor, Antigravity and Grok Build ask you on the phone, unless you choose Turbo.
- **Not a cloud sandbox or an online demo of the app.** The GitHub Pages demo builds `examples/web`, a sample web app. It is not the phone app.
- **Not a place where your credentials leave your machine.** Connector credentials stay on your PC. Iris contacts GitHub only for update checks, opt-in release watches and your tunnel gist, and Cloudflare only while the remote tunnel is on.

## Quick start

TypeScript · Node 22 · pnpm workspaces · vitest · eslint + prettier · tsup · zod

```bash
pnpm install
pnpm lint
pnpm test
```

Run the host (this builds the packages it needs, then starts it):

```bash
pnpm host
```

Serve the phone web app on your network. It listens on port 8787 by default:

```bash
pnpm phone
```

Build and sync Android + Desktop apps (from repo root):

```bash
pnpm sync:apps
```

Build the Android app directly (from `apps/phone`, with JDK 21; on Windows run `gradlew.bat`):

```bash
pnpm exec cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is written to `apps/phone/android/app/build/outputs/apk/debug/`.

The GitHub Pages demo at https://edwardlthompson.github.io/iris/ builds `examples/web`, a sample web app. It is not the phone app.

## For agents

| Doc | Role |
| --- | --- |
| [`docs/STATE.md`](docs/STATE.md) | Last completed sprint, next sprint, blockers |
| [`BUILD_PLAN.md`](BUILD_PLAN.md) | The sprint board: rows, status and notes |
| [`docs/PRODUCT_WORK_ORDER.md`](docs/PRODUCT_WORK_ORDER.md) | The product work order, with its appendices |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Choices made during sprints |
| [`docs/features/cli-legs.md`](docs/features/cli-legs.md) | Command-line legs: how each runs, the approval ladder, usage and limits, and the live check |

Read `docs/STATE.md`, then execute exactly one sprint from `BUILD_PLAN.md`. Commit on `sprint/NN-slug`. Never continue into the next sprint.

## For humans

Start here, then [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`docs/START_HERE.md`](docs/START_HERE.md). In Cursor: `/tour` or `/coach`.

## Contributing

Conventional Commits. Run `pnpm lint` and `pnpm test` before opening a PR.

## Security

Report vulnerabilities privately; see `SECURITY.md`.

## License

MIT. Bootstrapped from [agent-project-bootstrap](https://github.com/edwardlthompson/agent-project-bootstrap).

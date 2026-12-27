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

**Self-hosted phone remote for coding agents — evolved into your relentless, pocket-sized AI engineering partner.** The host runs silently on your computer. The Android app, the PWA, and the desktop app for Windows are the screens you use: pocket your phone, walk out the door, and let Iris keep driving your codebase, your scheduled bots, and your local creative studio.

Iris started as a way to send a prompt from your couch without sitting at your desk. Today it is a **full multi-agent command center**: it routes every prompt to the best-performing funded model on live benchmarks, pushes through test failures and side tasks without pestering you for routine choices, isolates per-repo chats across all your local and GitHub projects, remembers who you are in an AES-256-GCM encrypted local profile, and celebrates with onscreen confetti when a release ships.

Iris has no account of its own and no hosted backend. It contacts GitHub only for app update checks, opt-in release watches, and your secret tunnel gist; bot connectors reach mail, calendars, and GitHub strictly with credentials on your own machine; Cloudflare is contacted only while you opt into the remote tunnel.

## Why Iris Feels Magic

- **Pocket-First, Always-On Android Link:** Walk away from your desk and switch from Wi-Fi to cellular without dropping a turn. Iris's native Android foreground service keeps an authenticated, end-to-end encrypted WebSocket alive, wakes cleanly from Doze, and fires high-priority turn notifications (sound + vibration, even while the app is open) the moment a coding run, chat bot, or scheduled briefing finishes.
- **Relentless Autonomous Execution:** Tired of agents stopping halfway to ask *"Should I update the version or run the tests?"* Iris's continuation guard across both the LiteLLM/Venice pool and CLI legs (`Claude Code`, `Cursor`, `Antigravity`, `Grok Build`) refuses to bail out on routine engineering calls — it resolves failing tests, fixes broken callers, and finishes what you asked end-to-end.
- **Seamless Multi-Repo & Remote Repo Creation:** Switch between dozens of local repos on your PC with isolated per-repo chat histories (picking up the last thread for that repo, or starting fresh if none exist). Spot a GitHub repo that isn't cloned yet? **Tap to clone & switch.** Starting something brand new from your phone? **Create & Clone** spins up the GitHub repo, initializes it in `~/Documents/GitHub`, and locks Iris right onto it.
- **Personality Mirroring & Encrypted Local Profile:** Under **Settings → Agents → My Profile**, Iris learns your goals, daily context, repeated workflows, and communication vibe — encrypted locally with AES-256-GCM and shared across every code, chat, and schedule bot. Pick **Professional**, **Mirror Me** (matches your warmth, directness, or bossy/subordinate dynamic), or **Unfiltered / Banter**, and forget or reset any detail in one tap.
- **Earned Micro-Celebrations:** Enable **Release Watch** (on by default) and every time one of your repos ships a new GitHub release, Iris fires a fullscreen **Confetti Cannon + Web Audio Cheer** across your devices.

## Recommended Setup: One Credit Pool, Maximum Models

Iris works best with **Venice + LiteLLM + OpenCode**.

- **One place to buy credits (Venice)** gives you the frontier models that power Claude Code, Cursor, and more, **plus** the strongest coding/agentic models (DeepSeek, Qwen, GLM, Kimi, MiniMax).
- **LiteLLM** tracks every dollar locally with **0% gateway fee**, powering Iris's usage dial, soft-throttle caps, and per-bot budgets with real numbers.
- **OpenCode** delivers a high-quality agent experience without locking you into a single lab.
- **Daily LLMBenchmark.ai rankings** keep the in-app **75-model Model Ladder** and automatic fallback routing up to date — if a leg runs out of quota or errors out, Iris automatically promotes the next funded rung.

**[Get started in a few clicks →](docs/features/venice-featured-path.md)**

*(Optional: Venice offers a [Referral Program](https://veniceaihelp.zendesk.com/hc/en-gb/articles/4530102972447-Venice-Referral-Program-How-does-it-work) for bonus Pro credits — clearly labeled and never required. Direct CLI legs — Claude Code, Cursor, Antigravity, Grok Build, and local Ollama — remain first-class.)*

## Features: Everything Included

- **Live Streaming & Category Filters:** Streams thinking, tool calls, diffs, and results to your phone/desktop in real time, with a jump-to-end control and settled turn summaries.
- **Safety Ladder Your Way:** Choose **Turbo (YOLO)**, **Auto**, **Ask**, or **Ultra safe** per surface — or let bots self-permit the tools and skills they need to finish your request.
- **Slash Commands & Live Preview:** Expands repo `.claude/commands` and skills right from the composer with an in-app Glossary.
- **Bots, Schedules & Routines:** Run owner-only chat bots (like a Personal Assistant) and scheduled bots (like Argus Report or News Bot) with persistent per-bot memory, cron/interval routines, and natural-language schedule creation.
- **Zero-OAuth Local Connectors:** Search Thunderbird mail, read calendars (Google Calendar + Continuum `.ics`), and inspect GitHub PRs/issues via `gh` — credentials stay on your PC.
- **Media & Audio Studio:** Generate images and video via local **ComfyUI** (launched silently on Windows with `pythonw.exe` + auto-reconnect watchdog and VRAM probe) or cloud engines, plus generative **Audio** (music & speech TTS) and Windows desktop dictation.
- **Live UI OTA Sync & Updates:** Desktop and USB-connected Android load live UI updates immediately, while signed GitHub releases deliver in-app updates with one tap.
- **Local model list, with installs:** every open-weight model Artificial Analysis has scored that has public weights on Hugging Face, with its build, disk and VRAM need against your GPU. An Install button pulls it through Ollama, with progress and Cancel. A model too big for the card is marked “Too big”.
- **Co-authored commits:** every commit Iris makes ends with a `Co-Authored-By: Iris` line, and the phone shows the Iris logo beside it after a commit.
- **Steadier CLI readiness:** a slow readiness check keeps its last real reading for 30 minutes, so a timed-out probe no longer switches a leg off.
- **Named exports:** every export carries the local date and time before its extension, so one export never overwrites another.
- **Guardian guards:** Iris checks the shell, write and delete calls a model makes before they run, and stops a check that keeps failing the same way.
- **Bot-Team Ledger & Spend Caps:** Zod-validated per-bot monthly spend caps with `held by budget` + `Raise` controls, global delegation ledger (`~/.iris/ledger/rows.json`), six PM tools, audit table, and an `orchestrator` archetype (`docs/features/bot-team-ledger.md`).
- **Unified Activity Feed:** Append-only `~/.iris/feed/<yyyy-mm>.jsonl` log unifying code, bot, routine, media, and approval events with repo visibility filtering, trust marks, noise budgets, and a sixth Feed tab (`docs/features/activity-feed.md`).
- **OpenUI Island (Opt-In):** Offline-vendored `@openuidev/browser-bundle@0.2.4` (MIT) with an eight-component library, shipped `@openuidev/lang-core@1.4.2` prompt, mandatory markdown fallback, and safe six-verb action dispatch (`docs/features/openui-integration.md`).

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
| **Account / Cloud Lock-In** | **None** (100% self-hosted, MIT, zero telemetry) | Vendor accounts | Self-hosted | SaaS subscription + cloud | None |

Detailed feature-by-feature comparisons with similar remotes live in [Appendix E of the product work order](docs/PRODUCT_WORK_ORDER.md#appendix-e--competitive-ledger).

## Status

Each claim below is checked by the file in its last column. Status words: **Built** means the code is in the repo and its tests pass. **Open** means a check on a device, or against a live service, is still to run. **Not wired** means the code exists but nothing calls it.

| Claim | Status | Checked by |
| --- | --- | --- |
| A prompt is routed by a rules-based first-stage classifier | Built | `packages/host/src/route-prompt.ts` |
| The phone shows an estimated cost, marked with ~, for the leg and model | Built | `apps/phone/www/cost-ui.js` |
| Pairing uses a six-digit code on the LAN, then a signed challenge. After pairing the token is never sent | Built. Device checks open | [control-plane-security.md](docs/features/control-plane-security.md) |
| Every control message after pairing is sealed (XSalsa20-Poly1305) | Built | [control-plane-security.md](docs/features/control-plane-security.md) |
| Off-LAN access through an opt-in Cloudflare quick tunnel, with the address kept in a secret gist | Built. Mobile-data check open | [remote-access.md](docs/features/remote-access.md) |
| Cursor, Antigravity and Grok Build run with no editor window on the prompt path | Built and tested. Live check with no editor window passed. A prompt from the phone is not yet run | [cli-legs.md](docs/features/cli-legs.md) |
| Approval ladder for those legs: Turbo, Auto, Ask and Ultra safe | Built | [cli-legs.md](docs/features/cli-legs.md) |
| The live view keeps every item of a run, with a category filter | Built. Device checks open | [live-view-full-output.md](docs/features/live-view-full-output.md) |
| Slash commands expand before a leg is chosen. Commands that write files or push wait for Allow | Built. Device check open | [command-parity.md](docs/features/command-parity.md) |
| Prompt shaping adds only what a prompt lacks, and the live feed shows the sent text when it changed | Built. Live host check open | [prompt-shaping.md](docs/features/prompt-shaping.md) |
| The usage meter keeps reset times as absolute times, marks stale readings, and never refreshes a token | Built | [claude-usage-meter.md](docs/features/claude-usage-meter.md) |
| Release celebration in the app, once per tag, for GitHub repos you open in Iris. Enabled by default when Release watch is unconfigured | Built. Live GitHub check open | [release-celebration.md](docs/features/release-celebration.md) |
| Frontier ladder of 75 models, opened from Settings | Built. Phone check open | [frontier-ladder-view.md](docs/features/frontier-ladder-view.md) |
| The Live view ends each run with a settled line, and has a jump-to-end control | Built. Device checks open | [live-view-full-output.md](docs/features/live-view-full-output.md) |
| Keep awake and sounds are switches in Permissions, and both stay on until turned off | Built. Device checks open | [keep-awake.md](docs/features/keep-awake.md) |
| The pool's LiteLLM listens on 127.0.0.1 only, and pool keys stay in LiteLLM | Built | `packages/pool/src/litellm.ts` |
| Bots answer in chat and run on schedules, with the approval level and reply tier each owner sets | Built. Phase 0 safety and speed items are open | [bots.md](docs/features/bots.md) |
| Bot connectors: mail search and drafts, Gmail, calendar, and GitHub reads. Each needs your own credentials | Built and tested. Live accounts not yet checked | [bot-connectors.md](docs/features/bot-connectors.md) |
| Routines: scheduled runs and polled triggers, with a phone editor | Built. Phone editor device check open | [routines.md](docs/features/routines.md) |
| Browser read and act, with a domain allowlist and the approval ladder | Built and tested. Not connected to bots yet | [browser-read.md](docs/features/browser-read.md) |
| Cloud Mode: the Local, Cloud and Auto model, with confirmation and persistence | Built and tested. Routing, adapters and host-offline detection not built | [cloud-mode.md](docs/features/cloud-mode.md) |
| Windows desktop dictation into the composer | Built. Device checks open | [desktop-dictation.md](docs/features/desktop-dictation.md) |
| App updates: launch and daily check, asks before download, keeps user data | Built and tested | [app-updates.md](docs/features/app-updates.md) |
| Crash capture is opt-in, sanitised, and never auto-sends | Built and tested | [crash-capture.md](docs/features/crash-capture.md) |
| After a new build the phone re-reads the tunnel address from the gist in full | Built and unit-tested. Device check after an update open | [remote-access.md](docs/features/remote-access.md) |
| Encrypted local user profile, style mirroring, and per-repo chat state isolation | Built | `packages/host/src/user-profile.ts` |
| Multi-repo discovery, remote GitHub clone-and-switch, and remote new-repo creation | Built | `packages/host/src/repo-catalog.ts` |
| Every open-weight model AA has scored, with public weights, is listed on the Legs sheet with its build, disk and VRAM. Installs show progress and Cancel | Built and tested. Device install check open | `packages/host/src/aa-local-models.ts` |
| Every commit Iris makes carries the Iris co-author line, written once | Built and tested | `packages/host/src/commit-trailer.ts` |
| The phone shows the Iris logo beside a co-authored commit | Built. Device check open | `apps/phone/www/commit-receipt-model.js` |
| A slow CLI readiness check keeps its last real reading for 30 minutes | Built and tested | `packages/host/src/reading-keeper.ts` |
| Every export file name carries the local date and time | Built and tested | `packages/host/src/export-names.ts` |
| Guardian guards check shell, write and delete calls before they run, and stop a repeated failing check | Built and tested | `packages/host/src/pool-guard-commands.ts` |
| Second-stage classifier for unclear prompts | Not wired | `packages/router/src/stage2.ts` |
| Ledger that learns from estimate-versus-actual cost | Not wired | `packages/ledger/src/calibration.ts` |

The sprint board is `BUILD_PLAN.md`. Each feature doc in `docs/features/` lists its own open checks.

## Legs

| Leg | How Iris runs it | Phone approvals |
| --- | --- | --- |
| Claude Code | `claude -p`, as a child process, with no window | None. It runs without phone approvals |
| Cursor | `agent acp`, Cursor's own CLI, with no window | Turbo, Auto, Ask, Ultra safe |
| Antigravity | `agy acp`, with no window | Turbo, Auto, Ask, Ultra safe |
| Grok Build | `grok agent stdio`, with no window | Turbo, Auto, Ask, Ultra safe |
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
  Host --> Router["Router + 75-Model Benchmark Ladder"]
  Router --> Legs["Claude Code, Cursor, Antigravity, Grok Build"]
  Router --> Pool["Venice / LiteLLM / OpenCode / Ollama"]
  Host --> Bots["Scheduled & Chat Bots + Local Connectors"]
  Host --> Media["Silent ComfyUI + Cloud Media & Audio"]
```

A prompt goes from your phone or desktop app to the host on your PC, gets enriched with your encrypted local profile and per-repo chat state, and routes to the best funded leg or bot — with zero cloud lock-in.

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

## Compare

Comparisons with similar remotes are in [Appendix E of the product work order](docs/PRODUCT_WORK_ORDER.md#appendix-e--competitive-ledger).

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

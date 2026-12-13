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

**Self-hosted phone remote for coding agents.** The host runs on your computer. The Android app, the PWA and the desktop app for Windows are the screens you use: the phone for the first two, the window on your computer for the third. Each prompt is routed by a rules-based classifier, and the phone shows an estimated cost for it.

Iris has no account of its own and no hosted backend. It contacts GitHub to check for a new Iris release (at launch and every 24 hours; it asks before it downloads anything), for the release watch (opt-in), and for the secret gist that holds the tunnel address. Bot connectors reach mail, calendars and GitHub only with credentials you add yourself. It contacts Cloudflare only while the tunnel is on.

## Recommended Setup: One Credit Pool, Maximum Models

Iris works best with **Venice + LiteLLM + OpenCode**.

- **One place to buy credits (Venice)** gives you the frontier models that power Claude Code, Cursor, and more, **plus** the strongest Chinese coding/agentic models (DeepSeek, Qwen, GLM, Kimi, MiniMax).
- **LiteLLM** tracks every dollar locally with **0% gateway fee**, powering Iris's usage dial and budgets with real numbers.
- **OpenCode** delivers a high-quality agent experience without locking you into a single lab.
- **Daily LLMBenchmark.ai rankings** keep the in-app Model Ladder and routing up to date automatically.

**[Get started in a few clicks →](docs/features/venice-featured-path.md)**

*(Optional: Venice offers a [Referral Program](https://veniceaihelp.zendesk.com/hc/en-gb/articles/4530102972447-Venice-Referral-Program-How-does-it-work) for bonus Pro credits — clearly labeled and never required. Secondary direct CLI legs such as Claude Code, Cursor, Antigravity, Grok Build, and OpenAI Codex remain fully supported.)*

## Features

- Sends a prompt from your phone to a coding agent on your computer, and streams the run back: thinking, tool calls, edits and results. The live view keeps every item, and a category filter hides the kinds you do not want.
- Runs Claude Code as a command-line process. Cursor, Antigravity and Grok Build run as command-line processes too, over ACP (the Agent Client Protocol), so no editor window has to stay open for them.
- Asks the phone, at the approval level you choose, before a command-line leg runs a tool: Turbo, Auto, Ask or Ultra safe. Claude Code runs without phone approvals.
- Keeps a prompt on the leg you chose. Once a run starts, a failure never moves it to another leg.
- Expands slash commands from the repo's command files on any leg. Commands that write files or push wait for your Allow.
- Pairs over your LAN with a six-digit code, and seals every control message after pairing. Off your LAN, access is an opt-in Cloudflare quick tunnel.
- The Live view ends each run with a settled line and shows a jump-to-end control when you scroll up. On a portrait phone the feed keeps at least 240 px, and the chat takes at most 60 %.
- Shows a Model ladder of 75 models on a chart of score against cost per task, coloured by performance or by company. A company a connected leg serves shows the program that leg runs.
- Previews a slash command above the text box as you type it, and lists every command, with its meaning, in a Glossary in Settings.
- Keeps the screen awake while the app is open (Keep awake), and plays a haptic on the Android app for each kind of event, with a select tick for each Settings pick.
- Watches GitHub for new releases of the repos you open, only when you switch Release watch on in Settings. It is off until you do.
- **Bots.** Owner-only assistants that run on the PC and talk to you from the phone. Each has a persona, an optional pinned model, a chat or repo mode, a web-search switch, an approval level and a reply tier. Chat bots get the connector tools below.
- **Connectors for bots.** Search mail (Thunderbird, Gmail), read and add calendar events (Google Calendar, plus a read-only Continuum `.ics` export), and read your PRs and issues through the `gh` CLI. Reads run at Ask. A mail draft is saved unsent, and a new event waits for your approval. Setup is one file, `connectors.json`, that the host reads on each call.
- **Routines.** Scheduled bot runs and triggers, polled by the host every 30 seconds, with a cheap model that decides whether a run is needed. The phone has an editor for them.
- **Browser reads and actions.** The host can read a page from a domain you allow, and act on it, with each step going through the same approval ladder. Built, but not yet offered to the bots.
- **Desktop dictation (Windows).** A mic button in the desktop composer turns speech into text, with the recognizer running on the PC.
- **App updates.** Checks for a new release at launch and every 24 hours, asks before it downloads or installs, and keeps your data.
- **Opt-in crash reports and feedback.** Crashes are kept in a local queue, sanitised before they are saved. Nothing is sent without your action.
- **Cloud Mode (planned).** The phone will default to Local, and can switch to cloud or auto paths for when the PC host is unreachable. The mode model is built. Routing and the cloud adapters are not.
- **Self-healing tunnel address.** When the saved routes fail, the phone reads the current tunnel address from the sealed gist. After a new build is installed, it reads the gist in full instead of trusting a cached "unchanged" answer.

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
| Release celebration in the app, once per tag, for GitHub repos you open in Iris. Off until the owner switches on Release watch in Settings | Built. Live GitHub check open | [release-celebration.md](docs/features/release-celebration.md) |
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

**Stop** ends a run. The CLI gets a cancel, and the process tree is killed after a five-second grace. This is built, but it has not been exercised live yet.

A leg that reports a plan or rate limit is parked until the limit clears, and Iris says when it will try again.

## How it fits

```mermaid
flowchart LR
  Phone["Android app or PWA"] -->|LAN or tunnel| Host["Iris host on your PC"]
  Host --> Router["Router: rules-based classifier"]
  Router --> Legs["Claude Code and command-line legs"]
  Router -.->|optional| Pool["Pool: LiteLLM on 127.0.0.1"]

```

A prompt goes from the phone to the host on your PC, then through the router to Claude Code or a command-line leg. The pool is optional.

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

Serve the phone web app on your network. It listens on port 8787 by default. The host does not serve it:

```bash
pnpm phone

```

Build the Android app (from `apps/phone`, with JDK 21; on Windows run `gradlew.bat`):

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
|---|---|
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

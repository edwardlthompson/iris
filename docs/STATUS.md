# Iris Status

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

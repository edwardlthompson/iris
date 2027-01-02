# Iris Gap List — Full Code-Level Audit (2026-12-20)

> **Baseline:** `main` @ `840a609` (`v1.4.0`, UI 302). Replaces the 2026-12-13 / 2026-12-15 snapshot (still recoverable via `git show HEAD:GAP_LIST.md`), which had rolled 356 rows into [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md) and reported `0` partial / `0` missing across A–D and `1` parked in E. A direct code-level re-audit across `packages/host/src/`, `packages/pool/src/image/`, `packages/adapter-*/src/`, `packages/{push,relay-core,router,ledger,plutus,thread,handoff,workspace,usage,wizard}/`, and `apps/phone/www/` found extensive **broken wiring, black-hole WebSocket handlers, dead modules, silent data loss, security gaps, and missing 2026 parity features**.
>
> **Scope:** Code bot, chat bot, schedule/routine bot, platform/security/extensibility, image generator/studio, and skills. **Excluded:** hosted vendor cloud VM / cloud-service infrastructure (listed in **Section G**, not scored). **Included:** cloud-agent *features* that can run locally or self-hosted (PR auto-review, CI auto-fix, parallel worktree tasks, event-driven routines, webhooks, session sharing, artifact previews, visual proofs, memory consolidation).

**Status legend**

- ✅ **Shipped (verified)**: working end-to-end in code (host + reachable UI where applicable).
- 🟡 **Partial**: code exists, but part of the workflow, OS support, UI wiring, or parity feature is incomplete.
- 🔴 **Broken / Dead**: UI exists or code claims support, but runtime throws, silently drops fields, routes to a stub, or has zero non-test host handler/caller.
- 🔲 **Missing**: no working implementation.
- ⏸ **Parked**: waiting on OAuth/credential store or owner decision in [BUILD_PLAN.md](BUILD_PLAN.md).
- ❌ **Won't build**: explicitly out of scope (cloud VM hosting only; see Section G).

> **Sync rule:** Whenever a row in [BUILD_PLAN.md](BUILD_PLAN.md) finishes with full tests + device smoke, update the matching row here and record completion in [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md). Do **not** mark a feature `✅` for a type stub, prompt-only button, or unhandled WS message.

---

## Competitors benchmarked (late 2026)

- **Code Bot & Cloud-Agent Features:** Cursor (Cloud/Background Agents, Bugbot + Autofix, Projects/Coordinators, Composer, Rules, Checkpoints, Hooks, Plugins, Subagents, Browser, Rollouts), Claude Code (CLI + Desktop + Web + Cowork, Hooks, `SKILL.md` Skills, Plugins, Channels, Routines, Auto Mode classifier, Agent Teams, `/compact`/`/simplify`/`/loop`/`/statusline`/Vim/Voice, Rewind, Sandbox, Elicitation, Chrome extension, Managed Code Review), Google Antigravity (App/IDE/`agy` CLI/SDK, Swarms `/swarm`, Browser Subagent, Artifacts, Automations, Marketplace Plugins, MCP Apps), Meta Muse Code (`muse` CLI: persistent lead/subagent tree, managed Git worktrees, hooks, MCP `stdio`/`streamable_http`, `/plan`/`/grill`/`/goal`), OpenAI Codex CLI, Windsurf / Devin Desktop (Cascade/ACP/local-to-cloud handoff), OpenHands (Agent Canvas + ACP), Goose, Cline, Roo Code, Aider, Devin (workflow features only).
- **Chat Bot, Personal Agent & Automations:** OpenClaw (Gateway + Nodes, WhatsApp/Telegram/Discord/Slack/Signal/iMessage channels, `SOUL.md`, Heartbeat + Commitments, `MEMORY.md` / `DREAMS.md` consolidation, ClawHub skill registry, Talk Mode / Voice Wake, Canvas UI, Browser Relay, Home Assistant, node pairing & allowlists), Grok Bot 1.0 (event-driven routines, persistent background files/library, Secure Form/Vault/1Password, Teach-a-Task, primary-bot initiative, group chats, meeting notes, connectors, Grok Voice 3.0 full-duplex), Hermes Agent (Nous Research: closed-loop learning, FTS5 + LLM memory, self-authored `SKILL.md` loop, multi-platform gateway, plugin catalog), ChatGPT (Tasks, Projects, Canvas, Deep Research, GPT Voice, Custom GPTs), Perplexity (Deep Research, verified citations, Tasks), Gemini (Scheduled Actions, Gems, Workspace), Manus, Lindy, Poke, n8n / Zapier / Make.
- **Image Generator / Studio:** Midjourney v7/v8 (`--sref`, `--cref`, Omni Ref, Vary Region, web editor, video), OpenAI GPT Image (conversational editing, transparent BG, instruction following), Google Imagen / Nano Banana Pro (spatial multi-object control, photoreal edits, SynthID), Adobe Firefly (Generative Fill/Expand, Text-to-Vector, Structure/Style Ref, C2PA Content Credentials, video), Black Forest Labs FLUX 2 / Kontext / Fill / Redux, Ideogram v3/v4 (typography, Magic Fill, canvas, video), Recraft v4 (native SVG, brand palette locking, icon sets), Krea (real-time canvas, creative upscaler, product staging), Leonardo.ai (Elements, custom LoRA training, motion), Grok Imagine 2.0 (5-image ref edits, `21:9`/`5:2`, 1080p video), ComfyUI / InvokeAI / A1111.

---

## Live Counts (open audit rows)

<!-- counts:begin -->
| Section | 🔴 Broken / Dead | 🟡 Partial | 🔲 Missing | ⏸ Parked | ✅ Verified Ref* | Total Rows |
|---|---:|---:|---:|---:|---:|---:|
| **0. Critical Live Defects & Security** | 0 | 0 | 0 | 0 | 0 | 0 |
| **A. Code Bot** | 0 | 0 | 0 | 0 | 0 | 0 |
| **B. Chat Bot & Personal Agent** | 0 | 0 | 0 | 0 | 0 | 0 |
| **C. Schedule Bot / Routines / Heartbeat** | 0 | 0 | 0 | 0 | 0 | 0 |
| **D. Platform, Security & Extensibility** | 0 | 0 | 1 | 1 | 0 | 2 |
| **E. Image Generator & Studio** | 0 | 0 | 0 | 0 | 0 | 0 |
| **F1. Skills System Upgrades** | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total (0–F1)** | **0** | **0** | **1** | **1** | **0** | **2** |
<!-- counts:end -->

\*Every code/wiring item (`#117`–`#157`) is finished and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md) (2026-12-20, `UI 322`–`325`). Only **`D-008`** (Android 18 Beta 2 smoke — blocked on phone OTA / BIOS AMD SVM) and **`D-011`** (iOS companion app — parked per `BL-7`) remain below. Live third-party token/OAuth/SMTP/Azure checks remain in `BUILD_PLAN.md` Backlog (`BL-1`–`BL-2`). Locked choices (`A-016`, `A-018`, `A-042`) and `❌ Won't build` items (`E-003`, `G-008`, `G-009`, `G-011`) stay permanently listed at the bottom so future audits do not re-add them.

---

## 0. Critical Live Defects, Black-Hole Handlers & Security (Fix First)

These are **active runtime bugs, silent data loss, dead endpoints, or security flaws** found directly in current code. They should be fixed before adding net-new competitor features.

| ID | Status | Defect | Exact Evidence | Impact |
|---|---|---|---|---|
*All critical live defects (`X-004`, `X-005`, `X-006`, `X-007`) were fixed & verified on `UI 319`, and residual audit placeholders (`X-008`, `X-019`) were closed per owner decision `RL-10` (2026-12-20) and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md).*


---

## A. Code Bot

*(All active Section A items — including `A-043` (`#117`) and `A-069` cleanup — are completed and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md). Locked choices `A-016`, `A-018`, `A-042` stay in **Locked & Won't Build** below.)*

---

## B. Chat Bot & Personal Agent

*(All 16 Section B items — `#120`–`#123`, `#128`–`#136`, `#154`–`#156` — are implemented/wired, tested, and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md). External live checks await owner tokens in `BUILD_PLAN.md` Backlog.)*

---

## C. Schedule Bot / Routines / Heartbeat / Automations

*(All 27 Section C items — incl. `C-002`, `C-003`, `C-005`, `C-014`, and Linux `C-027` (`#119`, `#124`, `#125`, `#136`) — are completed and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md). macOS `caffeinate` stays parked per `BL-6`.)*

---

## D. Platform, Security, Portability & Self-Hosted Gateway

*Completed & moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md): `D-001`–`D-003`, `D-005`, `D-006` (Linux `#119`), `D-007` (OSS Windows signing `#157`), `D-009` (Linux `#119`), `D-010`, `D-012`–`D-024`, plus `X-020`–`X-022`. Remaining external items (`macOS` parked per `BL-6`):*
- **D-008** 🔲 **Android 18 Beta 2 (API 38) smoke** (`BUILD_PLAN.md` sole open row; blocked on CPH2655 OTA or AMD SVM in BIOS).
- **D-011** ⏸ **iOS companion app parked (`BL-7`)** (Android `ACTION_SEND` share-sheet shipped & verified live `UI 317`).

---

## E. Image Generator & Image Studio

*(All 44 active Section E items — incl. `E-006`, `E-009`, `E-010`, `E-023`, `E-042` (`#126`–`#127`) and all 17 Studio v2 workflows `E-011`–`E-038` (`#137`–`#153`) — are implemented, tested, and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md). `E-003` Midjourney is in **Locked & Won't Build** below.)*

---

## F. Skills System Upgrades & Recommended New Skills

*(All 12 F1 upgrades and 32/32 F2 skills shipped & verified on `UI 315`.)*

---

## G. Cloud-Agent Services (`CO-1`, `RL-1`–`RL-2`)

*(All 8 API-backed cloud agents — `G-001`–`G-003` (`#117`) and `G-004`–`G-007`, `G-010` (`#118`) — are implemented/wired, tested, and moved to [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md).)*

## Locked & Won't Build (Do Not Re-Add — `docs/DECISIONS.md`)

- **❌ Won't build (`RL-2`, no official public API):** **E-003 / G-011** (Midjourney), **G-008** (Grok Bot cloud desktop VMs), **G-009** (Manus). Re-open only if a vendor ships an official public API.
- **🔒 Locked intentional choices (`RL-5`):** **A-016** (keep strict `pool-guard-commands.ts`), **A-018** (keep shell pipes, skip fragile native `node-pty`), **A-042** (keep Cursor `"Grok Build"` label).
- **⏸ Parked platforms (`BL-6` / `BL-7`):** macOS packaging/`caffeinate`/hotkey/notarization, iOS companion app (`D-011`).

---

## H. Why the Prior `356 ✅ / 0 🟡 / 0 🔲` Claim Was Inaccurate (Spot Reconciliation)

The 2026-12-13 / 2026-12-15 pass moved 356 items into [COMPLETED_FEATURES.md](COMPLETED_FEATURES.md) claiming zero open gaps. Code inspection at `840a609` found many of those marks rested on **spec-only helpers, stub returns, unimported handlers, or broken UI wiring**:

| Prior Claim | Old File Status | Reality in Code @ `840a609` | Reopened As |
|---|---|---|---|
| Repo tools (`tool_query`) & Rules sheet (`repo_rules_*`) | ✅ | `control-tools.ts` & `control-rules.ts` are **never imported** in `control.ts`. | X-008, A-051 |
| Best-of-N, Team Board, Arena Run, In-flight Runs | ✅ | Dead code / unhandled WS messages (`arena_run`, `team_board_*`, `inflight_runs_*`). | X-008, A-033 |
| PR review comments, step checkpoints, shell exec, custom modes, plugins | ✅ | Zero non-test host WS handlers (`pr_review_comments`, `step_checkpoints_list`, `shell_exec`, `custom_modes_*`, `plugin_*`). | X-008, A-009, A-019, A-022, A-027, D-019 |
| Bot Stop, Branch, Feedback, Search, KB | ✅ | Zero host handlers (`bot_stop`, `bot_branch`, `bot_feedback`, `bot_search`, `bot_kb_*`). | X-008, B-001, B-035 |
| Schedule Snooze, Mute, Notify-on-Change, History Diff | ✅ | `schedule_snooze`/`mute` unhandled; `saveSchedule` wipes fields & coerces `"change"` → `"always"`; `recordRunHistory` never called. | X-008, X-010, C-011, C-015 |
| All 8 Routine Trigger kinds | ✅ | 5 of 8 (`file_change`, `webhook`, `git`, `email`, `calendar`) unimplemented in `tickOne`. | C-001 |
| Read-only modes (`plan`/`ask`/`review`) & Claude `Ask`/`Ultra` | ✅ | `control.ts:3946` passes `chatOnly: prepared.readOnly` (includes write/exec!); Claude maps Ask/Ultra to `acceptEdits`. | X-001, X-003, A-001 |
| Hunk accept / reject / revert in diff review | ✅ | `[data-hunk-accept]` toggles CSS only; `[data-hunk-revert]` reverts the whole file. | A-023 |
| Browser verification & visual checks | ✅ | `pool-browser.ts` discards PNG buffers; adversary gets no `screenshotPath`; `takeover` runs headless. | A-058, A-059 |
| PDF/DOCX/XLSX/PPTX reply export (`artifact-export.ts`) | ✅ | Never pipes `opts.content` to Python `sys.stdin.read()`. | X-014 |
| Audit log export | ✅ | Reads `cost-ledger.json` while ledger writes `cost-ledger.jsonl`. | X-015 |
| Remove BG, Export SVG, Creative Upscale, Video, Audio Gen | ✅ | `remove_bg`/`export_svg` hit `voice_clone` stub; `upscale_creative`/`video_motion` return unused specs; `audio_generate` unhandled; `exportSvgVector` wraps PNG in `<svg>`. | X-006, B-022, E-018, E-029, E-031, E-035 |
| Sketch/mask canvas, Favorites filter, Split Compare | ✅ | `paintGallery` & `thumbs` `ReferenceError`s; callback & arg mismatches on sketch/upscale. | X-005, E-016, E-039 |
| Local censorship labels & Studio controls | ✅ | `image-model-install.ts` omits `censored` (all show `[Uncensored]`); `sampler`/`scheduler`/`cfg`/`lockSeed`/`controlNet`/`adetailer`/`crefUrl`/`outpaint`/`lora` unwired. | X-004, E-007, E-010, E-014, E-015, E-022, E-024, E-027, E-028 |
| Hosted image engines (8 specs) | ✅ | 6 of 8 send OpenAI payloads and fail URL/async response schemas. | X-007, E-001 |
| Skills discovery, reading & `/skill-name` | ✅ | `skill_read` hits flat-`.md` `bot-skills.ts`; `pool-context.ts` slices to 20 (drops 9/29); `skillSlashPrompt` dead code. | X-011, S-001, S-002, S-003 |
| Hooks (`UserPromptSubmit`) | ✅ | Declared in `HOOK_EVENTS`, never invoked in `pool-runtime.ts`. | A-046 |

**Genuinely verified recent wins (`v1.4.0`):** `#112` cross-device read-state sync (`read-state.ts`), `#113` unread coding chats (`chat-new-line.js`), `#114` jump-to-first-unread FAB (`jump-unread.js`), `#116` Muse Code headless CLI leg (`muse-leg.ts`, `muse-exec-runner.ts`), permanent pairing (`MainActivity.java`, `IrisLinkPlugin.java`, `boot.js` `UI 302`), pure-Node 8-format `packages/host/src/documents/` renderer pipeline, and `supervisor/checkpoint.ts` temp-index git-ref snapshots.

---

## I. Audit Scope & Verification Notes

- **Audit method:** Three parallel read-only code audits (Code Bot, Chat/Schedule/Connectors/Voice/Memory, Image Studio & Skills) plus direct `Select-String` cross-verification in `packages/host/src/*.ts` (excluding `*.test.ts`), `apps/phone/www/images-tab.js`, `packages/host/src/skill-loader.ts`, `packages/host/src/pool-context.ts`, `packages/host/src/control.ts`, and `~/.iris/skills/` (29 dirs) / `.cursor/skills/` (18 dirs).
- **Competitor sources:** Web research across 2026 product documentation and release summaries for Cursor, Claude Code, Google Antigravity, Meta Muse Code, OpenClaw, Grok Bot 1.0, Hermes Agent, Codex CLI, Windsurf/Devin Desktop, OpenHands, Goose, Cline, Roo, Aider, Midjourney, GPT Image, Imagen/Nano Banana Pro, Adobe Firefly, FLUX 2/Kontext, Ideogram, Recraft, Krea, Leonardo, and Grok Imagine 2.0.
- **Not modified:** No source code, `BUILD_PLAN.md`, `COMPLETED_FEATURES.md`, or `apps/phone/www/ladder-snapshot.json` (left dirty for open PR #66) was edited. Only `GAP_LIST.md` was refreshed.
- **No runtime/device test run** was executed for this read-only audit; findings reflect static source inspection at `840a609`.

## 2027-01-01 — Build status for the GAP and STR rows

Board convention: ✅ means the row's host scope is built and tested. 🔲 means part of the host scope is still open. The last column names the phone or device part that is still open, which the host tests cannot cover. Each row's feature doc lists its tests.

| Row | Board | Host scope | Phone or device part still open | Doc |
|---|---|---|---|---|
| GAP-01 git producers | ✅ | built, tested | none | `docs/features/git-event-producers.md` |
| GAP-02 CI loop | ✅ | built, tested | push approval is not enforced by the loop (CI-1, FU-01) | `docs/features/ci-follow-through.md` |
| GAP-03 spec gates | ✅ | built, tested | phone screen (FU-02) | `docs/features/spec-planning-gates.md` |
| GAP-04 reviewer fix | ✅ | built, tested | phone screen (FU-02) | `docs/features/reviewer-fix-recheck.md` |
| GAP-05 trackers | ✅ | built, tested | Slack poller and credentials form (FU-03) | `docs/features/tracker-triggers.md` |
| GAP-06 security scan | ✅ | parse, format, confirmed post and scheduled scan built, tested (FU-04) | phone screen (FU-02) | `docs/features/security-scan-routine.md` |
| GAP-07 deploy watch | ✅ | built, tested | phone screen (FU-02) | `docs/features/deploy-watch.md` |
| GAP-08 meeting consent | ✅ | consent, store, `STR-02` diarization (RTF 0.061) & live Android mic/dictation verified (`8A`) | none | `docs/features/meeting-audio-consent.md` |
| GAP-09 phone alerts | 🔲 | host alert gate live (`PID 57264`), PWA & APK installed on `CPH2655` | enable git-event routine & read `ci_finished` shade line (`FU-05`) | `docs/features/waiting-and-ci-alerts.md` |
| GAP-10 remote workers | ✅ | decision RW-1 recorded; no build, by decision | none | `docs/features/remote-workers.md` |
| GAP-11 team steering | ✅ | verified; the listener stays off (TS-1) | owner decision (FU-07) | `docs/features/team-steering-check.md` |
| STR-01 duplicate review skip | ✅ | built, tested | none | `docs/features/strengthen-wins.md` |
| STR-02 meeting diarization | ✅ | models downloaded (MIT + Apache-2.0), `meeting-diarize.ts` tested & smoked (RTF 0.061) | none | `packages/host/src/meeting-diarize.ts` |
| STR-03 plan rows | ✅ | approved steps are board rows (SB-1); change-proposal folders built (CP-1) | none | `docs/features/strengthen-wins.md` |
| STR-04 phone voice check | ✅ | fixed `voice.js` `addListener` crash; live PC-speaker dictation verified on `CPH2655` (`8A`) | none | `apps/phone/www/voice.js` |
| STR-05 rewind preview | ✅ | preview and per-hunk revert built, tested (RH-1) | none | `docs/features/strengthen-wins.md` |
| STR-06 subagent view | ✅ | status view and worktree lifecycle built, tested (WT-1, WT-2) | none | `docs/features/strengthen-wins.md` |
| STR-07 routine chaining | ✅ | chaining and run-log labels built, tested (SB-4) | phone run-log label for the chain trigger | `docs/features/strengthen-wins.md` |
| STR-08 knowledge-base chunks | ✅ | parse-then-chunk built, tested; workspace covered by bot worktrees, uploads declined (KB-1) | none | `docs/features/strengthen-wins.md` |
| STR-09 PR comment fix | ✅ | built, tested | phone button (FU-02) | `docs/features/strengthen-wins.md` |
| STR-10 lock-screen status line | ✅ | privacy-safe status line wired (`AL-1`) & APK installed on `CPH2655` | none | `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java` |
| STR-11 inbound channels | ✅ | channel messages queued, start no run (IR-1) | owner decision (FU-07) | none |
| STR-12 skill search | ✅ | search and shared libraries built, tested (SK-1) | phone use | `docs/features/strengthen-wins.md` |
| STR-13 eval gate | ✅ | gate and controls built, tested; local eval gate only (EV-1) | none | `docs/features/strengthen-wins.md` |

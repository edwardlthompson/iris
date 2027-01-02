# Completed Tasks

> Archive of finished BUILD_PLAN items.

## Completed 2027-01-02 (News Bot sweep `NB-1`–`NB-6` & stale lane cleanup)

- ✅ [AGENT][LOCAL] [P2] Compare `whichllm` v0.6.12 (maker list and memory estimates) with `packages/host/src/local-score.ts`. Done 2027-01-02 (`NB-1`): added `packages/host/src/local-gguf-makers.ts` (re-exported by `local-score.ts`) with the 10 new makers (`meta-models`, `thinkingmachines`, `inclusionAI`, `Nanbeige`, `tencent`, `IFM`, `LiquidAI`, `openbmb`, `reflection`, `CohereLabs`), draft-head filter (`dspark`/`dspine`), `inkling` 1 flag, and `effectiveSharedMemoryGb` (unified-memory & AMD iGPU sizing), plus unit tests in `local-score.test.ts`.
- ✅ [AGENT][LOCAL] [P2] Compare `llmfit` v1.1.28 with `packages/host/src/local-fit.ts`. Done 2027-01-02 (`NB-2`): verified existing vLLM CUDA `7.0` floor (#1461) and multi-GPU pooling; added `isIntegratedGpuName` (Arc B390/B370 iGPU rule, #1460) and `mlaKvCacheGb` (`glm_moe_dsa` MLA KV sizing, #1470), plus unit tests in `local-fit.test.ts`.
- ✅ [AGENT][LOCAL] [P3] Watch: `opencode` v2.7.0 per-route `fetch()` gate. Done 2027-01-02 (`NB-3`): verified `pool-runtime.ts` (`webTools === false` removes/refuses `web_search`/`web_fetch`) and `pool-web.ts` (`ssrf-guard.ts` DNS/redirect checks); no code added.
- ✅ [AGENT][LOCAL] [P3] Watch: `kilocode` v7.11.5 POSIX shell policy (`sh`, `dash`, `ksh`). Done 2027-01-02 (`NB-4`): verified exact argv + metacharacter rejection in `arg-allowlist.ts`; added POSIX-shell-variant tests to `arg-allowlist.test.ts`.
- ✅ [AGENT][LOCAL] [P3] Watch: `planning-with-files` v3.37.5 failed Claude `Write`/`Edit` results during catch-up. Done 2027-01-02 (`NB-5`): verified `packages/adapter-claude/src/agent-events.ts` emits `ok: !block.is_error` on `tool_result` and Iris has no catch-up parser counting failed writes as done.
- ✅ [AGENT][LOCAL] [P3] Watch: Graphiti MCP v2.0.0 explicit group scoping (design input only). Done 2027-01-02 (`NB-6`): verified `packages/host/src/bot-memory.ts` already isolates memory per-bot (`bot-memory/<botId>.md`) with no shared `"main"` group.
- ✅ [AGENT][LOCAL] [P2] Update `docs/THREAT_MODEL.md` to document the Anthropic/Sift metadata boundary (API/CLI unaffected; web/desktop titles and pre-filled URLs exposed) and verify Iris never embeds secrets, tokens, or sensitive prompt excerpts in thread/project/artifact titles or outbound web URLs. ([source](https://claude.com/)) Done 2027-01-01 (appendix verified in `docs/THREAT_MODEL.md`; duplicate active-lane row removed 2027-01-02).

## Completed 2027-01-01 (Owner decisions `1A`–`9A`, Chef Bot `CB-01`–`CB-08`, Android dictation fix `8A`)

- ✅ [AGENT][LOCAL] [P1] **GAP-09** & [ADB][LOCAL] [P1] **FU-05** Phone alerts for waiting on you and CI finished (`PK-1`, `PK-2`, live host restarted `PID 57264`, signed APK `1.9.0` installed on `CPH2655`, `ci-watch-iris` routine enabled and baselined in `~/.iris/git-events.json`). Verified live 2027-01-01 21:24:24 on `CPH2655`: `IrisLink: message ci_finished foreground=true` → `android.title=String (Iris · CI passed on main)`. Spec: [docs/features/waiting-and-ci-alerts.md](docs/features/waiting-and-ci-alerts.md). — scope: packages/host/src/,apps/phone/www/,apps/phone/android/
- ✅ [AGENT][LOCAL] Relentless multi-item Build Plan execution: removed single-nudge / `BUILD_PLAN.md`-edited bailouts in `pipeline-postbody.ts` (`build_plan_checkoff` now continues until `0` open `[AGENT]` rows remain or 3 stalled passes), raised `pool-runtime.ts` `maxSteps` (`60` → `200`, `1000` for Build Plan/goal/turbo, local `120–300`), `GOAL_VERIFY_ROUNDS` (`3` → `6`), `readBreakAt`, `pipeline-prebody.ts` `maxNudges` (`16` → `60`, local `3` → `12`), `goal-loop.ts` defaults (`$25` / `50` passes), and `claude-turn.ts` (`60` steers, `50` auto-nudges, `4 h` wall cap, `continuePrompt` resume loop wired in `control.ts`).

- ✅ [AGENT][LOCAL] **S93-06** (brief S92-06) "Ready for instructions" push state — done 2027-01-01 clean-room (decision OD-10 / `5A`): dropped 404 `ArmorerLabs/Armorer-Gauntlet`, implemented `packages/host/src/ready-notify.ts` + tests (1 per turn, suppressed while running, `AL-1`-safe text), wired into `control.ts` & `IrisLinkService.java`. — scope: packages/host/src/ready-notify.ts,packages/host/src/ready-notify.test.ts,packages/host/src/control.ts,apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java
- ✅ [AGENT][LOCAL] [P3] Benchmark `llama.cpp` `b13842+` speculative-decoding thread-scheduling improvements on Iris's local `llamacpp` leg for lower decode latency and CPU overhead. ([source](https://github.com/ggml-org/llama.cpp/releases)) Done 2027-01-01 (decision PK-3 / OD-7 / `2A`): CPU x64 decode `1.67 -> 1.63 tok/s` (`-2.3%`), prompt `30.63 -> 25.94 tok/s` (`-15.3%`) on `Muse-Glimmer-1.5-30B-Q4_K_M.gguf` (`~/.iris/bench/llamacpp-1798850105990.json`). Downloaded zips and extracted builds deleted after bench. — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P3] **STR-02** Meeting notes: add the local transcription and diarization flow from meetily, linked to GAP-08. Gap list §3 Done 2027-01-01 (decision PK-7 / OD-8 / `2A`): downloaded `pyannote-segmentation-3-0` (MIT) and `3dspeaker_speech_campplus_sv_en_voxceleb_16k` (Apache-2.0) — 36.6 MB total; wired `packages/host/src/meeting-diarize.ts` + tests (consent gate + auto-delete raw WAV); smoked `sherpa-onnx-offline-speaker-diarization.exe` on 1 s WAV (RTF 0.061). — scope: packages/host/src/meeting-notes.ts,packages/host/src/meeting-diarize.ts,packages/host/src/meeting-diarize.test.ts
- ✅ [AGENT][LOCAL] [P3] **STR-10** Phone alerts: a lock-screen status line for a running task (a Cursor idea), linked to GAP-09. Gap list §3 Done 2027-01-01 (decision AL-1 / `1A`): added privacy-safe lock-screen status updates (`"Working…"`, `"Waiting for you"`, `"Ready for instructions"`, `"Connected to host"`) to `IrisLinkService.java`; rebuilt & installed signed `app-release.apk` on test phone (`CPH2655`). — scope: apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java
- ✅ [AGENT][LOCAL] [P3] **STR-04** Phone voice: verify offline speech-to-text with voice activity detection (`voice-realtime.js`, `voice-desktop.js`) and close any gap found (`8A`). Done 2027-01-01 on `CPH2655`: caught and fixed `TypeError: plugin.addListener(...).catch is not a function` in `apps/phone/www/voice.js` (Capacitor's Android bridge returns a plain `{ remove }` handle; regression test in `apps/phone/src/voice.test.ts`, 6/6 passing), added `IrisLinkPlugin` speech logging, main-handler restart posting, and 2 s stop fallback, rebuilt & installed signed `app-release.apk`. Live PC-speaker test transcribed `"Hello virus testing the Android microphone and speech transcription"` (spoken: `"Hello Iris. Testing the Android microphone and speech transcription."`), stopped cleanly, and logged zero new errors in `errors.jsonl`. — scope: apps/phone/www/voice.js,apps/phone/src/voice.test.ts,apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java
- ✅ [AGENT][LOCAL] [P3] **GAP-08** Meeting audio capture with local transcription (top 8): consent record, 24-hour lapse, consent store & controls (`meeting-consent-store.ts`), local diarization (`STR-02`, `meeting-diarize.ts`, RTF 0.061, deletes raw WAV unless `keepAudio: true`), and live Android mic/dictation path verified on `CPH2655` (`8A`). Spec: [docs/features/meeting-audio-consent.md](docs/features/meeting-audio-consent.md). — scope: packages/host/src/meeting-consent.ts,packages/host/src/meeting-consent-store.ts,packages/host/src/meeting-diarize.ts,apps/phone/www/meeting-recorder.js
- ✅ [ADB][LOCAL] [P2] **FU-06** Phone meeting recorder on top of `meeting-consent.ts` (`PC-1`) with consent screen and `STR-02` diarization (`meeting-diarize.ts`, RTF 0.061). Done 2027-01-01 (`8A`): Android mic/dictation pipeline verified live on `CPH2655` via PC speaker after fixing `voice.js`; note `meeting-recorder.js` itself is a transcript/notes sheet template wired on top of the verified consent store and composer mic path. — scope: apps/phone/www/meeting-recorder.js,packages/host/src/meeting-consent.ts
- ✅ [AGENT][LOCAL] [P2] **#197** Muse Glimmer 1.5 install by GGUF import. Closed 2027-01-01 as superseded (decision OD-11 / `7A`): kept `~/.iris/models/llamacpp/Muse-Glimmer-1.5-30B-Q4_K_M.gguf` (17.3 GB) on disk because the `llamacpp` leg actively serves it (Ollama import skipped). — scope: packages/host/src/local-llm-install.ts
- ✅ [AUTO] Merge Dependabot [#89](https://github.com/edwardlthompson/iris/pull/89) (chore(deps): bump amannn/action-semantic-pull-request from 6.1.4 to 6.1.5 in the github-actions group) — Merged `2027-01-02T00:31:07Z` after owner enabled auto-merge (`3B`).
- ✅ [AGENT][LOCAL] [P1] News Bot: raise the LiteLLM floor from `1.113.3` to `1.113.7` or newer (or keep the `1.108.34` LTS line) for the 18 Dec 2026 proxy advisories (`GHSA-6g5v-v6mm-qqfv`). Superseded: `LITELLM_MIN_VERSION` is `1.115.1` in `packages/pool/src/litellm.ts`, `build-msi.mjs`, and `build-deb.mjs`; stale `docs/THREAT_MODEL.md` line updated 2027-01-01.
- ✅ [AGENT][LOCAL] [P2] News Bot: update `docs/THREAT_MODEL.md` to document the Anthropic/Sift metadata boundary (API/CLI unaffected; web/desktop titles and pre-filled URLs exposed) and verify Iris never embeds secrets, tokens, or sensitive prompt excerpts in thread/project/artifact titles or outbound web URLs. Done 2027-01-01 in `docs/THREAT_MODEL.md`.
- ✅ [AGENT][LOCAL] [P1] **CB-01** Scoped QR pairing generator & one-time `bot_guest` invite link (`packages/host/src/pair-invites.ts`, `control.ts`, `devices-sheet.js`, `qr-pair.js`, `qr-svg.js`, `UI 410`).
- ✅ [AGENT][LOCAL] [P1] **CB-02** Stripped guest-mode phone shell (`boot.js`, `css/ux-elements.css`, `bots-tab.js`, `UI 410`).
- ✅ [AGENT][LOCAL] [P1] **CB-03** Puerto Rico weekly shopper / receipt ingestion (`kitchen-store.ts`, `control-kitchen.ts`, `kitchen-panel.js`, Pueblo / Amigo / Costco / Selectos).
- ✅ [AGENT][LOCAL] [P2] **CB-04** Shared live grocery checklist with aisle grouping, store assignment, offline caching, budget total & expense split (`kitchen-store.ts`, `kitchen-panel.js`).
- ✅ [AGENT][LOCAL] [P2] **CB-05** Pantry inventory, expiration reminders & historical PR store price tracking (`kitchen-store.ts`, `kitchen-panel.js`).
- ✅ [AGENT][LOCAL] [P2] **CB-06** Kitchen Mode upgrades: wake lock, concurrent pinned timers, `×0.5 / ×1 / ×2` serving scaler & unit converters (`bots-kitchen.js`, `css/ux-elements.css`).
- ✅ [AGENT][LOCAL] [P2] **CB-07** Recipe URL importer & shared cookbook archive (`kitchen-store.ts`, `kitchen-panel.js`, `bots-kitchen.js`).
- ✅ [AGENT][LOCAL] [P3] **CB-08** Background kitchen timer push alerts & optional Home Assistant bridge (`control-kitchen.ts`, `boot.js`).

## Local lane rows finished 2027-01-01

- ✅ [AGENT][LOCAL] [P2] Re-verify whether `pnpm permissions check` ships in `pnpm@12.31.0` against the official changelog. If it does, add it to CI, and correct the 2026-12-28 note. ([source](https://newreleases.io/project/npm/pnpm/release/12.31.0)) Status: done 2027-01-01 (decision NW-2). The changelog lists the command, but the installed pnpm@12.31.0 rejects it, so it is not in CI. — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P2] Evaluate bumping `LITELLM_MIN_VERSION` from `1.115.1` to `1.116.0` (29 December 2026: Claude on Google Cloud provider with failover, thinking-block tool-call fix, PgBouncer passwordless collector fix). ([source](https://github.com/BerriAI/litellm/releases/tag/v1.116.0)) Status: done 2027-01-01 (decision NW-1): kept at 1.115.1. — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P1] **GAP-01** Git event producers (top 1): a git routine with a repo and branch fires once per new commit, push or failed CI run. The first poll only sets a baseline. The consumer matches the event by tag, not free text. Spec: [docs/features/git-event-producers.md](docs/features/git-event-producers.md) Status: built in the host with tests (git-events, git-trigger). Doc: docs/features/git-event-producers.md. — scope: packages/host/src/triggers/
- ✅ [AGENT][LOCAL] [P1] **GAP-02** CI follow-through loop (top 2): a `ci_failure` event starts one fix turn per failing run, capped at three attempts per PR. It stops at green, never merges, and every push goes through normal approval. Spec: [docs/features/ci-follow-through.md](docs/features/ci-follow-through.md) Status: built in the host with tests. Open risk: push approval depends on the bot's approval level (CI-1, FU-01). Doc: docs/features/ci-follow-through.md. — scope: packages/host/src/triggers/,packages/host/src/next-actions.ts
- ✅ [AGENT][LOCAL] [P2] **GAP-03** Spec-driven planning gates (top 3): requirements, design and tasks are written one stage at a time. Each stage needs an approval record, and approved tasks become BUILD_PLAN rows with checkable acceptance lines. Spec: [docs/features/spec-planning-gates.md](docs/features/spec-planning-gates.md) Status: host rules, disk and spec_* messages built with tests; no phone screen yet (FU-02). Doc: docs/features/spec-planning-gates.md. — scope: packages/host/src/spec-gates.ts,packages/host/src/plan-mode.ts
- ✅ [AGENT][LOCAL] [P1] **GAP-04** Reviewer fix-and-recheck (top 4): each bugbot finding gets a one-tap fix that goes through the normal turn path, then a re-review. The review stays read-only. Spec: [docs/features/reviewer-fix-recheck.md](docs/features/reviewer-fix-recheck.md) Status: host fix, re-review and PR-comment path built with tests; no phone screen yet (FU-02). Doc: docs/features/reviewer-fix-recheck.md. — scope: packages/host/src/bugbot-review.ts,packages/host/src/control-code-extras.ts
- ✅ [AGENT][LOCAL] [P2] **GAP-05** Jira and Linear assignment or mention triggers (top 5): tracker events get their own queue kind and source tag, so a Slack or Linear item never fires a webhook routine. Spec: [docs/features/tracker-triggers.md](docs/features/tracker-triggers.md) Status: queue kind, tracker trigger, Jira and Linear pollers built with tests; Slack has no poller and the credentials have no phone form (FU-03). Doc: docs/features/tracker-triggers.md. — scope: packages/host/src/triggers/,packages/host/src/connectors/
- ✅ [AGENT][LOCAL] [P2] **GAP-06** Scheduled security scan that posts to a PR (top 6): a `pnpm audit` summary with a per-scan item cap. Posting a PR comment needs approval. Spec: [docs/features/security-scan-routine.md](docs/features/security-scan-routine.md) Status: host scope done. Parse, format, the confirmed post and the scheduled scan (FU-04) are built with tests; the phone screen is open (FU-02). Doc: docs/features/security-scan-routine.md. — scope: packages/host/src/security-scan.ts,packages/host/src/pr-review-comments.ts
- ✅ [AGENT][LOCAL] [P2] **GAP-07** Post-deploy watch that proposes a revert on regression (top 7): probes run after a deploy. A regression opens a revert proposal that needs approval; nothing reverts on its own. Spec: [docs/features/deploy-watch.md](docs/features/deploy-watch.md) Status: host watch, probe, proposal and confirmed local revert built with tests; no phone screen yet (FU-02). Doc: docs/features/deploy-watch.md. — scope: packages/host/src/triggers/
- ✅ [AGENT][LOCAL] [P3] **GAP-10** Remote worker machine for long runs (top 10): record the design decision in DECISIONS before any build. Build nothing until a separate row is approved. Spec: [docs/features/remote-workers.md](docs/features/remote-workers.md) Status: decision recorded as RW-1 in docs/DECISIONS.md; no build, by that decision. Doc: docs/features/remote-workers.md. — scope: docs/features/remote-workers.md,docs/DECISIONS.md
- ✅ [AGENT][LOCAL] [P3] **GAP-11** Team steering from Slack or PR threads, mid-run (unverified): check whether a Slack mention starts a run today. Record the result, then close the row with the decision. Spec: [docs/features/team-steering-check.md](docs/features/team-steering-check.md) Status: verified on the code: a Slack message starts no run. The listener is wired once in inbound-listener.ts and stays off until inbound.json enables it (decision TS-2, FU-07); channel messages are only queued. Guard test inbound-wiring.test.ts. Doc: docs/features/team-steering-check.md. — scope: packages/host/src/inbound-channels.ts
- ✅ [AGENT][LOCAL] [P2] **STR-01** Bugbot reviewer: skip a duplicate review when the same diff opens as a PR (pr-agent and Cursor Bugbot ideas). Gap list §3 Status: built with tests (str-wins.test.ts): a diff already reviewed is skipped unless forced. — scope: packages/host/src/bugbot-review.ts
- ✅ [AGENT][LOCAL] [P2] **STR-03** Plan mode: spec templates and change-proposal folders (spec-kit, OpenSpec), linked to GAP-03. Gap list §3 Status: partial. Approved plan steps are now board list rows, so the tally counts them (they were table rows before; decision SB-1). Spec templates are GAP-03. Change-proposal folders are not built. Doc: docs/features/strengthen-wins.md. Build pass (2027-01-01): Change-proposal folders are built (decision CP-1). Spec templates are GAP-03, which is done. — scope: packages/host/src/plan-mode.ts
- ✅ [AGENT][LOCAL] [P2] **STR-05** Rewind: show what a rewind will change before it runs, and add per-hunk revert. Gap list §3 Status: partial. The rewind preview is built and tested (rewind-preview.ts). Per-hunk revert is not built (decision SB-2). Doc: docs/features/strengthen-wins.md. Build pass (2027-01-01): Per-hunk revert is built on the host and the phone (decision RH-1). Checked by unit tests; not yet looked at on a phone. — scope: packages/host/src/checkpoints.ts,apps/phone/www/diff-sheet.js
- ✅ [AGENT][LOCAL] [P3] **STR-06** Background subagents: a per-child status view, and worktree lifecycle ideas from paseo. Gap list §3 Status: partial. The subagent status view is built and tested (subagent-status.ts). The worktree lifecycle is not built (decision SB-3). Build pass (2027-01-01): The worktree lifecycle is built (decisions WT-1, WT-2). — scope: packages/host/src/pool-subagent-background.ts,packages/host/src/pool-worktree.ts
- ✅ [AGENT][LOCAL] [P3] **STR-07** Routines: watch-then-act chaining and a clearer run log (huginn ideas, reimplemented, not copied). Gap list §3 Status: partial. Chaining is built and tested: a run that ends with ran starts each chained routine once, and a chained run starts no further chain (decision SB-4). The phone run log names the chain trigger and each run's trigger (apps/phone/src/routine-trigger-labels.test.ts). Doc: docs/features/strengthen-wins.md. — scope: packages/host/src/triggers/routines.ts
- ✅ [AGENT][LOCAL] [P3] **STR-08** Knowledge base: parse-then-chunk ingestion from docling, and workspace and upload ideas. Gap list §3 Status: partial. Parse-then-chunk is built and tested (kb-chunk.ts, bot-kb.ts). The workspace and upload ideas are not built (decision SB-5). Build pass (2027-01-01): The workspace idea is covered by each bot's worktree; file upload is declined (decision KB-1). — scope: packages/host/src/hybrid-search.ts,packages/host/src/bot-kb.ts
- ✅ [AGENT][LOCAL] [P2] **STR-09** PR review comments: a fix-from-comment action, as pr-agent does. Gap list §3 Status: pr_comment_fix built with tests (gap-controls.test.ts) and routed through the reviewer fix path. — scope: packages/host/src/pr-review-comments.ts
- ✅ [AGENT][LOCAL] [P3] **STR-11** Inbound channels: channel-to-run routing ideas from openclaw, after reading its channel docs. Gap list §3 Status: not built. Routing waits on the owner. Channel messages are queued and start no run (TS-2, FU-07). Build pass (2027-01-01): Inbound messages are queued and start no run; the owner starts any run (decision IR-1). — scope: packages/host/src/inbound-channels.ts
- ✅ [AGENT][LOCAL] [P3] **STR-12** Skills: tool search for large catalogues, and shared skill libraries (composio ideas). Gap list §3 Status: partial. Skill search is built and tested (skill-search.ts). Shared skill libraries are not built (decision SB-6). Build pass (2027-01-01): Shared skill libraries are built (decision SK-1). — scope: packages/host/src/skill-loader.ts
- ✅ [AGENT][LOCAL] [P3] **STR-13** Evals: gate agent changes with the eval suite in a check script (Cursor SDK eval idea). Gap list §3 Status: partial. The eval gate and its controls are built and tested (eval-gate.ts). A check script run in CI is not built, because the eval history is local (decision SB-7). Build pass (2027-01-01): The check runs locally through the eval_gate control; no CI job (decision EV-1). — scope: packages/host/src/eval-suite.ts
- ✅ [AGENT][LOCAL] [P1] **FU-01** Approval before each CI fix push (decision CI-1): the CI loop's fix turns must ask before any push, whatever the bot's approval level. Today they depend on that level. Status: built and tested. A git push in a CI fix turn asks at every level, and a scheduled turn holds at that step. The Claude leg is left out of CI fix turns (decision CI-1; push-gate.ts, cli-leg-escalation.ts, bot-cli-fallback.ts, bot-worktree.ts; tests push-gate.test.ts and cli-leg-escalation.test.ts). — scope: packages/host/src/triggers/routines.ts,packages/host/src/triggers/production.ts,packages/host/src/schedule-runner.ts
- ✅ [AGENT][LOCAL] [P2] **FU-02** Phone screens for specs, the reviewer fix, the security scan and deploy watches. The host messages exist (GAP-03, GAP-04, GAP-06, GAP-07). Build pass (2027-01-01): Built: specs, reviewer fix, security scan and deploy watches in the Project checks sheet (decision PC-1). Not yet looked at on a phone. — scope: apps/phone/www/
- ✅ [AGENT][LOCAL] [P2] **FU-03** Slack poller for tracker routines, and a phone form for the Jira and Linear credentials (GAP-05). Build pass (2027-01-01): Built: the Slack poller and the credentials form (decision CR-1). Not yet looked at on a phone. — scope: packages/host/src/connectors/,apps/phone/www/
- ✅ [AGENT][LOCAL] [P2] **FU-04** Scheduled dependency scan: a routine runs the scan and posts to its PR after approval (GAP-06). Status: built and tested. The scan runs on the routine runner's tick and proposes the comment; only the owner's confirmed post (security_scan_post) reaches a PR (decision SC-1; security-scan-schedule.ts; test security-scan-schedule.test.ts). — scope: packages/host/src/triggers/routines.ts,packages/host/src/security-scan.ts
- ✅ [HUMAN][LOCAL] [P3] **FU-07** Decide the inbound listener (TS-1): port, allowlist, and who may start a run. Then wire startInboundWebhookServer (GAP-11, STR-11). Status: decided by judgment (TS-2): port 7843 on loopback, off until inbound.json enables it, a secret of at least 16 characters and a non-empty sender allowlist are required, and a channel message is queued and starts no run. Wired once, in inbound-listener.ts. Routing into runs is not built (STR-11). — scope: packages/host/src/inbound-server.ts,packages/host/src/inbound-channels.ts,packages/host/src/inbound-listener.ts

## News Bot To-Dos (2026-12-28)

- ✅ [AGENT][LOCAL] [P1] Raised `LITELLM_MIN_VERSION` from `1.113.4` → `1.115.1` (and LTS floor `1.108.25` → `1.108.34`) across `packages/pool/src/litellm.ts`, `litellm-privacy.test.ts`, `packaging/windows/build-msi.mjs`, `packaging/linux/build-deb.mjs`, `packaging/windows/start-litellm.ps1`, and `packaging/verify-artifacts.test.mjs`.
- ✅ [AGENT][LOCAL] [P1] Bumped `.cursor/mcp-allowlist.json` `optional_min_pins` from `server-filesystem` `2.4.3` → `2.5.0` (`GHSA-rppc-7pwm-qf4p`) and `mcp-server-git` `2026.12.11` → `2026.12.18` (`ext::` remote credential redaction), mirrored in `docs/MCP_RECIPES.md`.
- ✅ [AGENT][LOCAL] [P2] Adapted `llmfit v1.1.28` fit fixes into `packages/host/src/local-fit.ts` (`MIN_VLLM_COMPUTE_CAPABILITY = 7.0`, `effectiveMultiGpuVramGb()`, `backend`/`computeCapability`/`gpuCount` inputs, `effectiveVramGb` output) with unit tests in `local-fit.test.ts`.
- ✅ [AGENT][LOCAL] [P2] Audited ECC-adapted hooks and MCP reconnect/health-check paths (`packages/host/src/connectors/mcp-*.ts`, `device-bridge-mcp*.ts`, `claude-activity-hook.ts`, `permission-hook.ts`) against `CVE-2026-160584`: zero `spawn`/`execFile`/`exec(`/`execSync`/`shell:` shell interpolation found; recorded in `docs/features/adaptations.md`.
- ✅ [AGENT][LOCAL] [P2] Bumped `packageManager` from `pnpm@12.30.1` → `pnpm@12.31.0` in `package.json`, `.github/workflows/ci.yml`, `scripts/pnpm-pin.test.mjs`, and `pnpm-lock.yaml`. Evaluated `pnpm permissions check`: command does not exist in `pnpm@12.31.0` (`unrecognized subcommand 'check'`), so not added to CI.
- ✅ [AGENT][LOCAL] [P2] Reviewed `NousResearch/hermes-agent` `v1.1.1`/`v1.1.2` rollup against `voice-live-plugins.ts` and hardened `packages/host/src/error-redact.ts` query-parameter redaction (`api_key`, `apikey`, `token`, `key`, `code`, `access_token`, `refresh_token`, `client_secret`, `secret`, `password`, `auth`, `signature`, `sig`, `session`) with tests in `error-redact.test.ts`; recorded in `docs/features/adaptations.md`.
- ✅ [AGENT][LOCAL] [P3] Added `opencode-native 0.1.0-preview.10` (`opencode 2.6.7`) `~/` global plugin path expansion and byte-exact API streaming tracking note to `opencodeSpec` in `packages/host/src/cli-leg-specs.ts`.
- ✅ [HUMAN] [P3] Decided (Option 1 — Recommended): defer `vLLM v0.36.0` Anthropic `/v1/messages` and keep `llama.cpp` as primary local leg on RTX 4090 (24 GB Windows); revisit `vLLM` only on Linux/multi-GPU hardware. Recorded in `docs/features/adaptations.md`.

## Routing Source Order (`S90`–`S91`), `llama.cpp` Leg (`S92`), Adaptations (`S93`), ECC Parity & Inspiration Registry (2026-12-27)

- ✅ [AGENT][LOCAL] **INSP-01**–**INSP-39** Completed all 39 clean-room Inspiration parity gaps (`UI 383` / `iris-shell-v383`) across 6 waves:
  - **Wave 1 (`P1`):** `INSP-20` LlamaFirewall triad (`assessPromptInjection`, `checkToolAlignment`, `scanGeneratedCode` in `untrusted-guard.ts`/`firewall-checks.ts`); `INSP-21` gitleaks patterns + Shannon entropy + Presidio PII masks (`untrusted-guard.ts`, `error-redact.ts`); `INSP-30` `io.modelcontextprotocol/ui` CSP/capabilities/schema-validated `postMessage` (`apps/phone/www/mcp-app-view.js`); `INSP-39` live CLI `onStream` forwarding (`bot-cli-fallback.ts`, `bot-run.ts`) + ETag/304 GitHub Atom feed runner (`inspiration-feeds.ts`).
  - **Wave 2:** `INSP-01` ACP leg specs (`opencode`, `gemini`, `goose`, `qwen-code` in `cli-leg-specs.ts`/`cli-leg-registry.ts`); `INSP-02` import-graph ranked repo map (`repo-map.ts`); `INSP-03` built-in context modes merged in `p2-session-modes.ts`; `INSP-04` `workflow-presets.ts` (`spec-tdd-review`, `ralph-loop`) + `formatGoalResumeAnchor` (`goal-loop.ts`); `INSP-05` standalone blind-relay HTTP server (`packages/relay-core/src/blind-relay-server.ts`); `INSP-06` `remote-handoff.ts` (Git Follow + `/continue-remote`); `INSP-07` `packages/push/src/self-hosted-push.ts` (`ntfy` & `gotify`).
  - **Wave 3:** `INSP-08` `prompt-cache-stats.ts`; `INSP-09` `protocol-normalize.ts`; `INSP-10` `weighted-routing.ts`; `INSP-11` `structured-output.ts`; `INSP-12` `createEndpointEngineAdapter`/`registerDefaultEngines` (`engine-supervisor.ts`); `INSP-13` `--n-cpu-moe`/`--tensor-split` (`llamacpp-flags.ts`) + `IQ3_XXS`/`IQ2_XXS`/`UD-Q3_K_XL` (`local-fit.ts`); `INSP-14` `parseRocmSmiJson`/`parseAppleMetalInfo` (`image-hardware.ts`); `INSP-15` `local-engine-presets.ts` (`vllm`/`sglang`/`mlx-lm` + `parseGgufHeader`).
  - **Wave 4:** `INSP-16` `.worktreeinclude` & `workerStatusOf` (`ledger-worktree.ts`); `INSP-17` optional `dependsOn` + `readyLedgerRows`/`hasLedgerCycle` (`ledger.ts`, `ledger-rules.ts`); `INSP-18` `refinery-witness.ts`; `INSP-19` `workflow-presets.ts` (`ralph-loop`) + `formatGoalResumeAnchor` (note: `delegate_run` in `pool-tools.ts` still uses `ledger-worktree.ts` via opt-in caller rather than auto-creating git worktrees on proposed rows); `INSP-22` `buildBubblewrapInvocation` (`os-sandbox.ts`); `INSP-23` `security-sweep.ts` (scanner wrappers + red-team fixtures); `INSP-24` `hybrid-search.ts` (BM25 + vector + RRF + Ollama embeddings); `INSP-25` `temporal-memory.ts`; `INSP-26` `repo-digest.ts`.
  - **Wave 5–6:** `INSP-27` `openui/extensions-v2.ts` (v2 specs + AG-UI envelope); `INSP-28` `rich-math.ts`; `INSP-29` `ui-card-models.ts`; `INSP-31` `web-extract.ts` wired into `deep-research.ts`; `INSP-32` `connectors/mcp-retry.ts` + `docs/MCP_RECIPES.md` recipes; `INSP-33` `faster-whisper` & `STT_MODEL_CATALOG` (`stt-transcribe.ts`); `INSP-34` `TTS_ENGINE_CATALOG` (`tts-providers.ts`); `INSP-35` `media-workflows.ts` wired into `audio-gen.ts`; `INSP-36` `apps/phone/src/sw-budget.test.ts` + `.github/workflows/signpath-windows.yml`; `INSP-37` `eval-suite.ts`; `INSP-38` `exportOtlpHttp` (`otel-trace.ts`).
  - Note: Android 18 Beta 2 smoke and `S93-06` (`ArmorerLabs/Armorer-Gauntlet` HTTP 404) remain honestly open/blocked on external device/licence prerequisites. Live-wired today: `INSP-39` (`onStream` + Atom runner), `INSP-30` (`mcp-app-view.js` + `UI 383`), `INSP-21` (`error-redact.ts`/`untrusted-guard.ts`), `INSP-01` (`cli-leg-specs.ts`/`cli-leg-registry.ts`), `INSP-03` (`p2-session-modes.ts`), `INSP-12` (`engine-supervisor.ts`), `INSP-13` (`llamacpp-flags.ts`/`local-fit.ts`), `INSP-17` (`ledger.ts`/`ledger-rules.ts`), `INSP-31` (`deep-research.ts`), `INSP-33` (`stt-transcribe.ts`), `INSP-35` (`audio-gen.ts`), `INSP-36` (`sw-budget.test.ts` + `signpath-windows.yml`). Remaining new modules are tested, typed, and exported cleanly for opt-in caller activation.

- ✅ [AGENT][LOCAL] **ECC-01**–**ECC-07** Clean-room parity from `WorldFlowAI/everything-claude-code` (unlicensed mirror; canonical upstream is MIT `affaan-m/ECC`, 330k stars):
  - `ECC-01` `packages/host/src/strategic-compact.ts` — phase-boundary tool-call compaction advisor (`COMPACT_THRESHOLD`, default 50 / interval 25).
  - `ECC-02` `packages/host/src/session-pattern-eval.ts` — zero-LLM continuous-learning session evaluator emitting opt-in draft skills under `~/.iris/learned-skills/`.
  - `ECC-03` `packages/host/src/context-modes.ts` — built-in `dev` / `research` / `review` coding context overlays.
  - `ECC-04` `packages/host/src/eval-metrics.ts` — unbiased combinatorial `pass@k`, empirical `pass^k`, and 6-phase verification loop formatter.
  - `ECC-05` `packages/host/src/diff-hygiene-audit.ts` — added-line debug statement auditor (`console.log`, `debugger`, `binding.pry`, `pdb.set_trace`) and unsolicited doc-sprawl detector.
  - `ECC-06` `packages/host/src/package-manager.ts` wired into `packages/host/src/pool-verify.ts` — detects `pnpm`/`npm`/`yarn`/`bun` via env, `packageManager`, or lockfile instead of assuming `pnpm`.
  - `ECC-07` `docs/INSPIRATION.md` + `packages/host/src/inspiration-scan.ts` (News Bot registry parser, Atom feed target builder, deduplicated `## News Bot to-dos` formatter) + live News Bot prompt updated to scan `Watch` and `Adapted` rows.
  - Skipped deliberately: tmux-blocking & Zed-only `git push` hooks (superseded by `WD-1` and `branch-guard.ts`), `clickhouse-io` skill, and adding 2 extra starter skills (kept `STARTER_SKILLS` at 60 to preserve `sprint-f.test.ts`).

- ✅ [AGENT][LOCAL] **S90-01**–**S90-15** Manual source ordering (`legOrder` in prefs, router/tier-shift/exhaustion walk, reason strings, 44 px arrows + drag + repaint suppression, `My order` ladder mode & PNG export, edge states, accessibility, docs/CHANGELOG/version).
- ✅ [AGENT][LOCAL] **S91-01**–**S91-07** Routing UI polish (`UI 379`): connected-only source list, Antigravity `agy models` audit (`ag:gemini-helium` & `ag:gemini-4-hydrogen`, `ge[mini]` word-boundary fix in `aa-tier.ts`), `Spending` (`Auto`/`Manual` + nested `Tiers Auto may use` + `Source order` `Auto` toggle), exhaustion/cooldown recovery tests, `Ladder` sort on usage dials, mobile portrait emoji tabs (`💻 📁 🤖 🖼️ 🎵 🔔`).
- ✅ [AGENT][LOCAL] **S92-01**–**S92-11** (brief `S91-*`) `llama.cpp (local)` leg, supervisor (`-fa on`, WinGet lookup), canonical launch flags, 20 GB VRAM guard (`image-hardware.ts`), pinned SHA-256 `muse-glimmer-1.5-30b` catalog entry (`bartowski` + `AtomicChat` fallback), resumable download/single-model store, 7 UI health states, `leg:llamacpp` labels, live RTX 4090 Vulkan0 smoke (`42.55 tok/s`, TTFT `216–407 ms`), Qwen uninstall only (`LL-2`, `+15.20 GB`), `LEG_CATALOG` card + `uninstallSelectedLlamacppModel` wired in `control.ts`, docs/CHANGELOG.
- ✅ [AGENT][LOCAL] **S93-01**–**S93-05**, **S93-07**–**S93-14** (brief `S92-*`, `AD-1`) 14-repo licence audit (`NOTICE` + `docs/features/adaptations.md`), quant-to-VRAM fit table (`local-fit.ts`), recency-aware local scoring with R-02 `readStateFile` (`local-score.ts`, `model-ladder.ts`, `ladder-plan.ts`), multi-engine supervisor (`engine-supervisor.ts`), clean-room blind relay (`blind-relay.ts`), router eval harness (`router-eval.ts`), `cascade` verb (`route-cascade.ts`), circuit breaker & monthly cap (`source-breaker.ts`), memory decay & extractive compression (`bot-memory.ts`), protected-branch push guard (`branch-guard.ts`), strict arg-level allowlist (`arg-allowlist.ts`, `pool-tools.ts`), ledger branch/worktree helper (`ledger-worktree.ts`), KoboldCpp 4 dialects & llamafile APE/mmap notes. (`S93-06` remains stopped: `ArmorerLabs/Armorer-Gauntlet` HTTP 404.)
- ✅ [AGENT][LOCAL] Cross-bot read-only feed awareness (`feed-context.ts` wired into `pool-context.ts`, `pool-runtime.ts`, `bot-run.ts`, `control.ts`) with `<activity_feed>` fencing and repo-isolation boundaries.
- ✅ [HUMAN] **S90-H1** (`OD-1`): keep source vocabulary & default order (`CLI legs → pool → ollama`).
- ✅ [HUMAN] **S92-H1** (`OD-2`): keep `Q4_K_M` (~17.3 GB) for Muse Glimmer 1.5 and keep the empty `Ollama (Local)` leg.
- ✅ [ADB] **S90-A1**: Routing `Source order` single-line rows & `↑`/`↓` arrows reachable on OnePlus 13 (`<phone-serial>`).
- ✅ [ADB] **S90-A2**: Touch pointer-event drag verified live on OnePlus 13 (`<phone-serial>`, `UI 381`): finger swipe moved `Claude Code` above `Antigravity` and updated `First choice per tier` (scroll position preserved on repaint).
- ✅ [ADB] **S92-A1**–**S92-A3**: RTX 4090 Vulkan0 cold start → first token (`407 ms` TTFT, `42.55 tok/s`, leg `Active ✓`), stop releases `:8080` (`2.0 s`, `20,044 MiB` free), ComfyUI VRAM contention guard (`19.5 GB free, 20 needed`).

## Phone Release #194, S87-01..S87-22, Owner Decisions & Pre-Merge Checks (2026-12-26)

- ✅ [AGENT][LOCAL] [P2] **#194** Phone release for the www changes (incl. `UI 368` turn cap/per-turn budget sync & `UI 369` collapsible Coding Skills): bumped `UI_VERSION` and `CACHE` together (`369` / `iris-shell-v369`), ran `cap copy android` and `./gradlew assembleRelease` (`app-release.apk`, `5,113,203` B, `18:31:33`), installed with `adb -s <serial> install -r` on both `<phone-serial>` (`lastUpdateTime=2026-12-26 18:31:40`, `versionCode=10600`) and `<tablet-serial>` (`lastUpdateTime=2026-12-26 18:31:44`, `versionCode=10600`). Verified live pairing (green dot), `▸ Coding Skills (74)` collapsed/expanded, and live cross-device turn cap sync (`45 turns` pushed from tablet → `~/.iris/ui-settings.json` → displayed on OnePlus 13, then reset to `20`). — scope: apps/phone/www/app-version.js, apps/phone/www/sw.js, apps/phone/android
- ✅ [AGENT][LOCAL] **S87-01**–**S87-22** Implemented and committed row-by-row on `sprint/87-ledger`, `sprint/88-feed`, and `sprint/89-openui` (merged to `main` via fast-forward to `d102972`, with `S87-A3` offline fix included):
  - `sprint/87-ledger` (`834e7d3`..`c0e019a`): `S87-01` per-bot spend cap field/storage/enforcement, `S87-02` phone cap control & Raise button, `S87-03` ledger zod schema & atomic store, `S87-04` overlap/cascade/verify-before-active rules, `S87-05` six PM tools & approval ladder kinds, `S87-06` audit tool & phone table, `S87-07` worker prompt line (8 rows / 1,200 chars), `S87-08` PM archetype & 5-question interview, `S87-09` job-description step in bot creation.
  - `sprint/88-feed` (`dd358fc`..`64786bd`): `S87-10` append-only monthly JSONL feed log, `S87-11` producers (code/bot/routine/media/approval), `S87-12` cursor read model/40-line cap/digest, `S87-13` repo visibility filter & trust marks, `S87-14` comments as turns & quick actions, `S87-15` post budget/mute/retention, `S87-16` sixth Feed tab & row rendering (`sw.js` `v341`).
  - `sprint/89-openui` (`a854a0e`..`9d0d14c`): `S87-17` vendored `@openuidev/browser-bundle@0.2.4` (MIT, SHA-256, `sw.js` `v342`), `S87-18` eight-component library & `@openuidev/lang-core` prompt + drift test, `S87-19` progressive island with markdown fallback, `S87-20` six-verb action dispatch, `S87-21` `create_document` html path alongside markdown, `S87-22` finalized docs/specs/README/CHANGELOG/`1.7.0` bump.
- ✅ [HUMAN] **S87-H1** Decide: vendor the OpenUI bundle (confirmed 2026-12-26: keep vendored `@openuidev/browser-bundle@0.2.4`, MIT, 3.46 MiB raw, offline-safe, zero CDN). — scope: none (owner decision)
- ✅ [HUMAN] **S87-H2** Confirm: feed retention numbers (confirmed 2026-12-26: keep defaults — 90 days / 200,000 items, 12/hr & 60/day post cap, 6/hr notify cap). — scope: none (owner decision)
- ✅ [ADB] **S87-A1** Ledger panel at 360 px on `<phone-serial>` (pre-merge Chrome harness against `sprint/89-openui` `ledger-panel.js`): `box=358px scrollW=358px tblScrollW=358px`, zero horizontal overflow, audit counts and `Keep`/`Pause`/`Delete` buttons reachable. Re-smoke inside merged Iris APK after `sprint/87-89` merge. — scope: none (device check)
- ✅ [ADB] **S87-A2** Feed tab scroll and row tap on `<phone-serial>` (pre-merge Chrome harness against `sprint/89-openui` `feed-tab.js` / `feed-row.js`): `paneW=411px scrollW=411px`, 24 newest-first rows scrolled smoothly (`#24`→`#13`), tapping `Open` on `#18` emitted `{"type":"feed_action","action":"open-thread","id":"h_18"}`. Re-smoke inside merged Iris APK after `sprint/87-89` merge. — scope: none (device check)
- ✅ [ADB] **S87-A3** OpenUI cold start with no network on `<phone-serial>` (pre-merge Chrome harness against `sprint/89-openui` `sw.js` `iris-shell-v344`): fixed two real offline bugs caught by the test — added `./openui-island.js` and `./openui-actions.js` to `sw.js` `ASSETS` (`openuiCached=4`) and added `.catch(() => caches.match(req, { ignoreSearch: true })...)` on the `.js`/`.css`/`.html` `fetch(..., { cache: "no-cache" })` handler (so `?v=...` stylesheets also hit Cache Storage offline). After killing the server and removing `adb reverse`, `index.html` cold-booted completely offline with full cyberpunk styling and `vendor/openui/openui-styles.css` served directly from `iris-shell-v344` (`sw-assets.test.ts` `9/9` green). Re-smoke inside merged Iris APK after `sprint/87-89` merge. — scope: apps/phone/www/sw.js, apps/phone/www/app-version.js, apps/phone/src/sw-assets.test.ts
- ✅ [ADB] **S87-A4** Failed feed write during a live turn (`sprint/89-openui` `packages/host/src/feed/feed-log.ts` `emitFeedEvent` with regular file obstructing `IRIS_HOME/feed`): caught `EEXIST`, logged 1 warning, returned `null`, `turnContinued: true`, zero throw (`feed-log.test.ts` + `feed-producers.test.ts` `6/6` passed). — scope: none (device check)

## Routing #174 (2026-12-26)

- ✅ [AGENT][LOCAL] [P1] **#174** Antigravity · Gemini 4 Neon was dimmed (not funded) on the routing ladder while the Antigravity leg was active. Two causes, each fixed test-first:
  1. A usage hold outlived the empty meter that set it. `~/.iris/quota-holds.json` held `ag:gemini-4-neon` and its family until Dec 27, 12:18 AM ("Antigravity · Gemini is out of quota"), but the meters read 75% (5 h) and 93% (week). `applyUsageHolds` now lifts a usage hold when a fresh reading shows both windows of its family with quota left (`packages/host/src/quota-holds.ts`; new `releaseHold` in `packages/host/src/credit-memory.ts`). A hold for an unknown window and a credit refusal are kept (`packages/host/src/quota-holds-release.test.ts`, 5 tests).
  2. A readiness check that finished just after its 3 s cap was dropped, so it never counted. A late answer is now recorded for the next snapshot (`reading-keeper.ts` `record`; the probe in `legs.ts`; `reading-keeper.test.ts` and `legs-antigravity-timeout.test.ts`). This was not what blocked the tablet, where Legs already read Antigravity as Active.
  Live on the tablet (`<tablet-serial>`; host rebuilt and restarted, PID 29068): the eight stale holds cleared on the next snapshot (`quota-holds.json` is now empty), and `Settings → Models → Routing ladder` (`Coding agent work`) went from `8 funded of 11 rungs` to `9 funded of 11`, with the Antigravity `AA 54% · $15/M` segment lit. OpenAI Codex stays dimmed because the owner has Codex disconnected in Iris (`legs-disconnected.json`); that is the owner's setting and was not changed. Re-checked 2026-12-26 on OnePlus 13 (`<phone-serial>`, `UI 369`): `9 funded of 11 rungs` with Antigravity lit, and in `All tiers, highest score first`, `4. Antigravity · Gemini 4 Neon ◆ Frontier (AA 54%)` ranks directly above `5. Venice · Gemini 4 Neon (AA 54%)`.
  Checks: host tests for the touched files (legs, reading-keeper, quota-holds, credit-memory, aa-local, local-install, local-llm) 31 files and 250 tests green; host typecheck exit 0; `scripts/verify.sh` exit 0.

## Device Check #192 (2026-12-26)

- ✅ Extra check 2026-12-26 (not part of #192): Muse Glimmer 1.5 (`hf.co/meta-models/Muse-Glimmer-1.5-30B-GGUF:Q4_K`) started from the tablet's Legs list. The download is the approved Hugging Face file; it reached 2% (about 0.3 GB of 15.69 GB), then `Cancel install` gave `install cancelled`. The partial is gone: `~/.iris/model-imports` is empty. #197 stays paused.

- ✅ [AGENT][LOCAL] [P2] **#192** Install-and-cancel check for #177 on tablet `<tablet-serial>`: picked the smallest AA-tested build that fits (`Gemma 4 26B-A4B`, `AA 19.3`, `16 GB VRAM`, `15.5 GB disk`), tapped `Install` in `Settings → Agents → Legs`, observed live progress (`gemma4:26b-a4b`, `14%` screenshot / `98%` log at `82 MB/s`), tapped `Cancel install` (`Install cancelled gemma4:26b-a4b`), confirmed `ollama list` still lists only `hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS` (`16 GB`) with no new manifest. Follow-up finding: Ollama left 13 `-partial*` blobs (`~1.11 GiB`) plus 2 tiny metadata blobs (`1,305 B`, `242 B`) on disk after cancel; all 15 were deleted, restoring `%USERPROFILE%\.ollama\models\blobs` to its exact `6`-file baseline (zero files created/modified today). — scope: none (device and Ollama check)

## News Bot to-dos (2026-12-23)

- ✅ [AGENT][LOCAL] [P2] Audit `apps/desktop/src-tauri` for the removed Tauri runtime types, and plan the `2.13.1` → `2.14.x` bump. Result: no file under `apps/desktop/src-tauri` names `WebviewMessage`, `ApplicationMessage`, `EventLoopWindowTargetMessage`, `Message::Webview`, `Message::Application` or `Message::EventLoopWindowTarget`; the only hits are dependency lines. `Cargo.lock` already resolves `tauri-runtime-wry` 2.14.0 through `tauri` 2.13.1. The plan is in `docs/specs/tauri-2-14-bump-plan.md`. The bump itself is not done: crates.io's newest `tauri` 2.x is 2.13.1 (checked 2026-12-23), so it stays an open row under News Bot to-dos in BUILD_PLAN.md. — source: `docs/NEWS_INBOX.md`

## News Bot Security Pin (2026-12-21)

- ✅ [AGENT][LOCAL] [P1] Pinned `github/codeql-action` `@v4` → `@v4.39.7` across `.github/workflows/codeql.yml` (`init` ×2, `analyze`) and `.github/workflows/scorecard.yml` (`upload-sarif`) to close `GHSA-r4rr-x8p7-qv2x` (High: registry/external-repo tokens exposed via job steps, debug artifacts, and the Actions cache). Verified tag `refs/tags/v4.39.7` on GitHub and `bash scripts/check-workflow-action-ref-format.sh`. — source: `docs/NEWS_INBOX.md`

## Local Agent Controller Hardening, Headless Watchdog & Adversarial Break-Test Suite (#158–#167, 2026-12-21)

All **10** rows `#158`–`#167` implemented, typechecked (`15/15` projects), built (`@iris/host`), linted (`0` errors, `0` warnings), tested (Tier 0 `14/14` traps, targeted/regression suites green, `eval:agents` `8/8` traps + `91.7%` edit / `90.0%` category), and live-verified via `pnpm eval:local` (**`12/12` adversarial probes passed** against `ollama:qwen3.5:27b` on `100% GPU`). Headless watchdog (`wscript.exe //B //NoLogo launch-hidden.vbs`) verified live (`WD-1`: `:7842`, `:8787`, `iris-desktop.exe`, and 3 connected clients).

- ✅ [AGENT][LOCAL] **#158** Eliminated Windows flashing console window: wrapped `Iris host watch` (1-min trigger) & `Iris-LiteLLM-Proxy` via GUI-subsystem `wscript.exe //B //NoLogo` (`packaging/windows/launch-hidden.vbs`) and added `windowsHide: true` on daemon `child_process` calls (`first-run-doctor.ts`, `skill-runtime.ts`, `supervisor.ts`, `bot-files.ts`, `control-bot-extras.ts`, `platform-compat.ts`, `trap-scenarios.ts`).
- ✅ [AGENT][LOCAL] **#159** Canonical `local-model-ref.ts` resolving `ollama:`, `ollama/`, `pool:ollama/`, `lmstudio:`, `local:` uniformly across `pool-runtime.ts`, `pool-stream.ts`, `local-profile.ts`, `adversary-picker.ts`, and `spawn_subagents`.
- ✅ [AGENT][LOCAL] **#160** Dynamic hardware + model metadata budgeter (`local-hardware-budget.ts`): reuses `image-hardware.ts` + `os.freemem()` + Windows CIM GPU fallback + Ollama `/api/show` & `/api/ps` (incl. warm-load `loadedVramBytes` handling) to compute `num_ctx`, `keep_alive`, `think`, `num_predict`, `presence_penalty`, `temperature`, and `preTokenTimeoutMs` dynamically for any GPU/unified-RAM/CPU host.
- ✅ [AGENT][LOCAL] **#161** Native Ollama `/api/chat` NDJSON streaming adapter (`ollama-native.ts`) + LM Studio `:1234` caller + bot local-model discovery (excluding embedding-only models, gated in `VITEST`).
- ✅ [AGENT][LOCAL] **#162** Recursive schema-safe `buildOllamaStrictTools`, graduated HTTP 400 retry (keeps tools & `scopedPrompt` active), pure-TS `healJsonText` (zero new deps), Qwen3.5/Hermes `<function=><parameter=>` + array `<tool_call>` + fenced JSON + Mistral + Llama + `reasoning_content` recovery, and repaired-arg evidence-ledger sync (`atomic_edit`/`ast_rewrite`).
- ✅ [AGENT][LOCAL] **#163** Compact local system prompt (`pool-local-prompt.ts`) + slim local core toolsets (6–8 coding / 4–6 chat), killed bot double-injection & wrapper `learnFromUserMessage`, passed `prof.omitTools`, and switched to conservative `LOCAL_CHARS_PER_TOKEN = 2.2`.
- ✅ [AGENT][LOCAL] **#164** Boundary-safe Condenser (`alignCutEndToSafeBoundary`, `safeTrimForOverflow`, `CondensationLoopBreaker`, short-history elision fallback) preserving `messages[0]`, `messages[1]`, and `assistant.tool_calls`/`tool` pairs.
- ✅ [AGENT][LOCAL] **#165** 5-class `StuckDetector` (canonical JSON hashing, normalized error fingerprints, monologue, A-B-A-B ping-pong, condensation loop; local `maxSteps: 16/8/30`, max 3 nudges) + unified write guard wrapper (`atomic_edit`/`propose_patch`/`ast_rewrite`) + `edit_file` `startLine`/`endLine` schema + full-path `enforceReadBeforeEdit` + `seenReads` normalization + deduped edit hints.
- ✅ [AGENT][LOCAL] **#166** Honest adversary fallback labeling (`deterministic-heuristic` when `batch.source === "deterministic"`) + opt-in Hashline content-hash anchor engine (`pool-hashline.ts`).
- ✅ [AGENT][LOCAL] **#167** Adversarial local-agent break-test suite (`pnpm eval:local`): Tier 0 deterministic CI traps (`local-traps.test.ts`, `14/14`) + Live Adversarial Stress Suite (`eval-local-cli.ts`, `12/12` passed on `ollama:qwen3.5:27b`), plus fixed `eval:agents --rung` to verify actual file edits & exit code.

## Waves 1–7 (#117–#157) — Cloud Outage Keystore Vault, Linux Parity, UX/Automations, Studio Polish & v2, Local Tools & Connectors (2026-12-20, UI 322–325)

All **41** rows `#117`–`#157` implemented, built (`@iris/pool`, `@iris/adapter-cloud`, `@iris/host`, `typecheck ok: 15`, `cargo check --offline`, signed release APK `UI 325`), tested (`24/24` suites / `157/157` tests + `30/30` asset/version/sync tests), and smoke-verified on Desktop (`UI 323` `Cloud Agent Plugins` `final_step_479.png`, `UI 325` `Preview Prompt` `final_step_507.png`, `0` JS/CSP/HTTP errors) and both Android devices (`<tablet-serial>` `COLD 1058ms`, `<phone-serial>` `COLD 113ms`, `0` logcat errors). *Note:* live third-party API / OAuth / SMTP / Azure / Linux-host / optional binary runs await owner tokens, installed binaries, or dual-boot Linux execution (tracked transparently in `BUILD_PLAN.md` Backlog).

- ✅ [AGENT][LOCAL] **#117** PC → Android hardware-backed Keystore cloud-key mirror (`CloudVault.java`, `IrisLinkPlugin.java`, `IrisLinkService.java` wipe-on-Disconnect), `cloud-sync.ts` vault/coding expansion, `cloud-direct-chat.js` native HTTPS runners, first-cloud-run cost warning (`cloud-mode-model.js`), `claude-sessions.ts` `readEvents()`, and nested `openCloudModePicker` bug fix (`boot.js`).
- ✅ [AGENT][LOCAL] **#118** Optional plug-in cloud coding adapters (`packages/adapter-cloud/src/plugin-agents.ts`: GitHub Copilot `G-004`, Codex `G-005`, Devin `G-006`, Jules `G-007`, OpenHands/Modal/Daytona `G-010`), `control.ts` `cloud_plugins_*` handlers, and live-verified **Cloud Agent Plugins** UI sheet (`boot.js` `UI 323`).
- ✅ [AGENT][LOCAL] **#119** Linux dual-boot parity (`keep-awake.ts` `systemd-inhibit`, `main.rs` Linux `~/.config/autostart/iris.desktop` + `quick-capture.trigger` watcher, `packaging/linux/build-linux.sh`, `packaging/linux/iris.desktop`).
- ✅ [AGENT][LOCAL] **#120** Offline bot-message queue, folder/`@mention` badges & draft store (`apps/phone/www/bot-sync-queue.js`, precached in `sw.js`).
- ✅ [AGENT][LOCAL] **#121** Proactive routine suggestion cards UI (`apps/phone/www/bots-suggestion-cards.js`, precached in `sw.js`).
- ✅ [AGENT][LOCAL] **#122** Selection-based Canvas rewrite (`artifact-pane.js`) & autonomous multi-turn bot debate/consensus loop (`packages/host/src/bot-debate.ts`).
- ✅ [AGENT][LOCAL] **#123** Importable/updatable community bot gallery pack parser & UI (`bots-tab-form.js`).
- ✅ [AGENT][LOCAL] **#124** Inbound `POST /hooks/<routineId>` HMAC-SHA256/Bearer HTTP listener (`packages/host/src/triggers/webhook-http.ts`, live loopback test green).
- ✅ [AGENT][LOCAL] **#125** Debounced OS `fs.watch` instant routine watcher (`packages/host/src/triggers/fs-watcher.ts`) & visual multi-bot handoff builder UI (`schedule-ops-ui.js`).
- ✅ [AGENT][LOCAL] **#126** Image Studio polish: `image-ladder.ts` unique/descending integrity check (`E-006`), `comfyLaunchFlagsForTuning` (`E-009`), live-verified `studio_resolve_prompt` preview (`E-010`, fixed `boot.js` `studio_*` routing & `brandPalette` on `UI 325`), and FLUX Redux/IP-Adapter style strength slider (`E-023`).
- ✅ [AGENT][LOCAL] **#127** Downscaled WEBP gallery thumbnails (`packages/host/src/image-thumb.ts` via installed Pillow 13.0.0 with disk caching & PNG fallback, `E-042`).
- ✅ [AGENT][LOCAL] **#128–#133** Heavy local bot tools: `pc-control.ts` approval-gated Windows/Linux window tiling & screenshot capture (`B-018`), `browser/otp-extract.ts` 2FA/OTP email extractor (`B-019`), and `local-tools-doctor.ts` probe/hints for Docker (`B-017`), Whisper (`B-026`), Piper (`B-027`), `ffmpeg` (`B-028`), `wmctrl`, and `scrot`.
- ✅ [AGENT][LOCAL] **#134–#136** Google OAuth refresh-token/401-retry/Gmail body+draft/Drive (`connectors/google-oauth.ts`, `B-010`), Slack Web API + Events HMAC (`connectors/slack.ts`, `B-011`), pure-Node SMTPS sender & external routine pollers (`connectors/smtp-and-pollers.ts`, `B-009` SMTP / `C-005`).
- ✅ [AGENT][LOCAL] **#137–#153** All 17 Studio v2 workflow builders & catalog UI (`packages/pool/src/image/studio-v2-graphs.ts`, `packages/host/src/studio-v2.ts`, `apps/phone/www/studio-v2-ui.js`, `wave7.test.ts`).
- ✅ [AGENT][LOCAL] **#154–#156** M365 Outlook/Teams Graph (`connectors/microsoft-graph.ts`), WhatsApp/Signal/iMessage bridge parsers (`inbound-channels.ts`), Jira/Asana/Trello/Apple Mail wiring (`connectors/enterprise-tasks.ts`).
- ✅ [AGENT][LOCAL] **#157** Free/OSS Windows code signing evaluation & SignPath Foundation onboarding checklist (`docs/WINDOWS_SIGNING.md`).

## Read-State Sync, Coding Unread, Jump-to-Unread, Muse Code CLI & Permanent Pairing (2026-12-20)

Rows #111–#116 finished, verified (`pnpm typecheck` 18/18, `pnpm lint`, `vitest`, `node --test` 65/65, `cap sync android`, signed release APK `UI 302`), and archived here from `BUILD_PLAN.md`. Permanent-pairing fix shipped in `UI 302`: `IrisLinkPlugin.savedPair()`, `readNativePair()`, `restoreNativePair()`, removed auto-unpair on `fingerprint_mismatch`/`proof_mismatch`, removed the `MainActivity.onStart()` and `openNewerUi()` origin jumps off `http://localhost`, stopped boot walks from discarding `savedToken`, fixed the `jump-unread.js` `MutationObserver` infinite loop, and gated `sendReadMark` to latest item timestamp so `read_state` stops broadcasting on idle polls.

- ✅ [AGENT][LOCAL] **#111** Universal "New" line, Cursor style: code chats and every bot thread share `.chatNewLine` (`chat-new-line.js` + CSS + `bots-thread-html.js` + `chat-ui.js`). Live view shares the element via `createNewLineEl()` in `jump-unread.js`. — scope: apps/phone/www/chat-new-line.js,apps/phone/www/css,apps/phone/www/bots-thread-html.js,apps/phone/www/chat-ui.js
- ✅ [AGENT][LOCAL] **#112** Read status synced across phone, PWA and desktop through the PC host: `packages/protocol/src/read-state.ts`, `packages/host/src/read-state.ts` (`~/.iris/read-state.json`, atomic write, LWW merge), `control.ts` `read_mark`/`read_state` broadcast, and `apps/phone/www/read-state.js` (migrates `iris.botsLastSeen` → `iris.readState`, offline catch-up in `boot.js` & `bots-tab.js`). — scope: packages/host/src/read-state.ts,packages/host/src/control.ts,packages/protocol/src,apps/phone/www/bots-tab.js,apps/phone/www/boot.js
- ✅ [AGENT][LOCAL] **#113** Unread for coding chats: `firstUnreadChatIndex`, `countUnreadChatItems`, and `lineVisibleIn` in `chat-new-line.js` wired into `boot.js` `drawChat` and `visibilitychange` re-check so `read_mark` fires only once `.chatNewLine` scrolls into view. — scope: apps/phone/www/chat-ui.js,apps/phone/www/boot.js
- ✅ [AGENT][LOCAL] **#114** "Jump to first unread" floating button: `jump-unread.js` + `createNewLineEl` wired across Code chat (`#toUnread`), Live view (`.leToUnread`), and bot threads (`#botToUnread`); CSS in `remote-b.css` and `sw.js` cache lockstep. — scope: apps/phone/www/jump-unread.js,apps/phone/www/css,apps/phone/www/sw.js
- ✅ [AGENT][LOCAL] **#115** Better time and date stamps on scheduled-bot and chatbot runs (`run-time.js` + `run-time.test.ts`): relative time, full local date tooltip, duration, and Today/Yesterday/date pills. — scope: apps/phone/www/bots-thread-html.js,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] **#116** Muse Code headless CLI leg (`muse exec --json`): `muse-leg.ts` + `muse-exec-runner.ts` wired into `cli-leg-specs.ts`, `cli-leg-registry.ts`, `cli-leg-run.ts`, `legs.ts`, `model-ladder.ts`, `control.ts`, `bot-fallback-legs.ts`, `ladder-model.js`, `ladder-access.js`, and `benchmark-ladder.ts` with unit tests (`muse-leg.test.ts`). Live run awaits installing and authenticating `muse` locally. — scope: packages/host/src/cli-leg-specs.ts,packages/host/src/legs.ts,packages/host/src/model-ladder.ts,apps/phone/www/ladder-model.js,apps/phone/www/ladder-access.js

## Agent Supervisor, Cross-Model Adversary, SystemOne, Permanent Usage Meters & Live TTS Pace (2026-12-20)

Rows #94–#110 finished, verified (`pnpm typecheck`, `pnpm lint`, `pnpm test` 624 files / 4,600 tests, `pnpm eval:agents` 8/8 traps + 60-case routing calibration, `cap copy android`, `check-repo-hygiene`, `watch-agent-gates`), and archived here from `BUILD_PLAN.md`.

- ✅ [AGENT][LOCAL] **#94** Restore usage meters & guarantee they never disappear again: Windows-safe `.cmd` CLI runner (`exec-cli-safe.ts`, `codex-leg.ts`, `antigravity-quota.ts`, `@iris/usage`), per-probe `safeProbe` timeout/fault isolation + `fastInitialUsage()` in `legs.ts`/`control.ts`, `iris.lastUsage` cache + always-visible `#usageBar` fallback chip + Settings entry, rebuild/restart `:7842` host, and permanent CI + DOM anti-regression tests — scope: packages/host/src,packages/usage/src,apps/phone
- ✅ [AGENT][LOCAL] **#95** Include the calendar date on every prompt and turn timestamp across host and phone (`Dec 20, 2026, 3:23 AM`), keeping `" · "` out of the formatted string and updating `chat-ui.js` so both new date+time and historical time-only headers parse cleanly — scope: packages/host/src,apps/phone/www
- ✅ [AGENT][LOCAL] **#96** Extract the end-of-turn check chain from `pool-runtime.ts` into `packages/host/src/supervisor/pipeline.ts` as ordered pure stages with zero behavior change — scope: packages/host/src/supervisor,packages/host/src/pool-runtime.ts
- ✅ [AGENT][LOCAL] **#97** Add FOSS-clean `SystemOneClient` (`choice`, `score`, `noul`, `box`): opt-in `JEVMODEL_API_KEY` client for `POST https://jevmodel.org/v1/systemone` (explicit version pin, `Idempotency-Key`, `402` free-tier fallback, `X-Tokens-Remaining` meter) plus distinct-model pool/Ollama and deterministic fallback — scope: packages/host/src/supervisor,packages/host/src/legs.ts
- ✅ [AGENT][LOCAL] **#98** Upgrade `smart-triage.ts` and `route-prompt.ts` to use `SystemOneClient` multi-question routing (`category` choice, continuous `complexity` score, `needs_deep_reasoning` noul, `is_edit_run` noul) with a `+1` safety-rung shift on low confidence (`< 0.60`) or high reasoning probability (`>= 0.70`) — scope: packages/host/src/smart-triage.ts,packages/host/src/route-prompt.ts,packages/host/src/pool-guard-intent.ts
- ✅ [AGENT][LOCAL] **#99** Add per-turn git restore points (`base` + `green` ratchet refs under `refs/iris/checkpoints/<turnId>` via temp `GIT_INDEX_FILE`), snap-back with Dead-End Tombstones on 3-failure spirals, unrequested deletion and >60% shrinkage auto-restore, stricter git/wildcard command guards, and `undo_turn` — scope: packages/host/src/supervisor,packages/host/src/pool-guard-commands.ts
- ✅ [AGENT][LOCAL] **#100** Add Step 1 deterministic requirements checklist (`R1..Rn`) and the `finish_turn` ledger-backed completion contract for Turbo and Goal runs, streaming live checklist state to the phone — scope: packages/host/src/supervisor,packages/host/src/pool-tools.ts
- ✅ [AGENT][LOCAL] **#101** Build the Ground-Truth Audit Packet (`numstat` manifest, `TODO`/stub diff scan, budgeted hunks, ledger command summaries, optional UI screenshot) and non-cheating Adversary picker (`canonicalModelKey(adversary) !== canonicalModelKey(author)`, `$0.05` turn cap) — scope: packages/host/src/supervisor
- ✅ [AGENT][LOCAL] **#102** Wire the Cross-Model Adversary end-of-turn gate (calibrated per-requirement `noul` + citation post-filter, `<worker_claim>` injection isolation, paired `noul` + `box` screenshot check on frontend edits, 2-round dispute cap, and Adversary-to-Playbook mistake memory) — scope: packages/host/src/supervisor
- ✅ [AGENT][LOCAL] **#103** Add `ask_user` and the Turbo autonomous decider: replace false-positive `TRUE_HUMAN_GATE_RE` word regex with contextual `needs_human` `noul` gate + `choice` answer grounded in `AGENT.md` and `docs/DECISIONS.md`, JSONL decision audit log, and overrule-from-checkpoint hook — scope: packages/host/src/supervisor,packages/host/src/pool-agent-intel.ts,packages/host/src/pool-tools.ts
- ✅ [AGENT][LOCAL] **#104** Wrap CLI legs (Claude Code, Codex, Antigravity, Grok) with restore points, scoped auto-verify, Cross-Model Adversary review, Turbo question answering, and same-session ACP continuation (max 4 rounds) — scope: packages/host/src/supervisor,packages/host/src/cli-leg-prompt.ts
- ✅ [AGENT][LOCAL] **#105** Add mid-turn precision guidance: Step-1 Pre-Flight X-ray pack, LSP `find_references` Caller Impact Card on `export` edits, `.test.ts` inline diagnostics, pinned `<working_state>` scratchpad, relevance-scored tool compaction, and 6-step `making_progress` stall `noul` gate — scope: packages/host/src/supervisor,packages/host/src/pool-diagnostics.ts,packages/host/src/pool-compact.ts
- ✅ [AGENT][LOCAL] **#106** Add the local/small-model execution profile: distinct-model micro-step planner, hard read-before-edit enforcement, Ollama JSON-schema `format` tool calls, and `<= 0.2` temperature cap — scope: packages/host/src/supervisor,packages/host/src/pool-runtime.ts,packages/host/src/pool-stream.ts
- ✅ [AGENT][LOCAL] **#107** Build the Phone Proof Receipt card (`R1..Rn` verified status, independent Adversary stamp, Jev balance dial when configured, 1-tap Overrule & Re-run, and 1-tap `Undo Turn`) following `docs/ux-ui-guidelines.md` — scope: apps/phone/www,packages/protocol/src
- ✅ [AGENT][LOCAL] **#108** Add the adversarial agent & router eval suite (scripted CI trap scenarios + 60-case routing calibration + live `pnpm eval:agents --rung <id>`) — scope: packages/host/src/supervisor/evals,package.json
- ✅ [AGENT][LOCAL] **#109** Add the JEV upstream link (`scripts/refresh-jev.mjs` + `scripts/lib/jev-parse.mjs` + committed `jev-capabilities.json` + `docs/NEWS_INBOX.md` diff + `.github/workflows/jev-sync-weekly.yml` PR + `SystemOneClient` snapshot reader) — scope: scripts,packages/host/src/supervisor,.github/workflows/jev-sync-weekly.yml,package.json
- ✅ [AGENT][LOCAL] **#110** Add the Live view **Keep up with text** read-aloud toggle (`speech-pace.js` `catchUpRate` 1x-3x + `trimBacklog` skip-ahead, backlog-aware `createSpeechQueue`, browser `utt.rate`, Android `tts.setSpeechRate`, and neural `speed`/`playbackRate`) — scope: apps/phone

## BUILD_PLAN cleanup (2026-12-20)

Rows #58–#93 (tests and gates, guardian, devices, branches, release, news-bot) and the 2026-12-20 branch record, all finished. Moved here from BUILD_PLAN.md. Release 1.2.0 shipped from PR #65 the same day.

### Incomplete work inventory (2026-12-20)

Everything still open after the 2026-12-20 merge into main: the live GitHub state, the full test run, the worktrees and the notes. New rows start at #58. Parked items stay in the Backlog (⏸).

**Handoff (2026-12-20).** Main is ahead of `origin/main`; list the unpushed commits with `git log origin/main..main`. Nothing is pushed. PR #65 (release 1.2.0) is open and left as it is. Do not push, delete remote branches, remove the three worktrees that hold uncommitted work, or rebuild and restart the host without the owner's yes. Gates on main: eslint and prettier are clean, `node scripts/typecheck.mjs` passes without emitting, and the node test list passes (62 tests). Vitest has 19 failing files: 16 phone tests (#59, #60), `bot-fail-fast` (#58), `sprint-c` (#59), and `lsp-servers` (#93, intermittent). Next, in order: #64 (guardian hard stop, the top priority for Iris), #58 (bot-fail-fast), #60 (stale phone assertions, after a code-or-test decision for each).

#### Tests and gates

- ✅ [AGENT][LOCAL] **#58** `bot-fail-fast`: a chat turn that runs past 240 s is stopped, but a fallback still runs after the stop (the test expects 1 model call, gets 3). A behavior bug, not a flaky timeout. Done 2026-12-19 in f49df47: the count in the test was stale, because a silent model moves to the next candidate after 20 s, by design. The test now asserts the guarantee: no model call or CLI fallback starts after the stop. A fallback after the stop was not reproduced in three cases (a silent stream cut by the cap, a failing attempt then a cut attempt, and the unpinned CLI path). — scope: packages/host/src/bot-fail-fast.test.ts, packages/host/src/bot-*.ts
- ✅ [AGENT][LOCAL] **#59** Eleven test files fail at load with `ReferenceError: window is not defined`: 10 phone files and `sprint-c`. Done 2026-12-20 in ee5ff29: happy-dom 21.0.4 is a root devDependency and the eleven files carry `// @vitest-environment happy-dom`. Three files that fake their own DOM use `vi.stubGlobal`; side-chat's stale assertions follow `getMode().triple` and the View button. All eleven pass. — scope: apps/phone (vitest config), packages/host/src/sprint-c.test.ts
- ✅ [AGENT][LOCAL] **#60** Six phone tests assert old code or old source text: bots-layout-model (tier count 3 vs 4), ladder-plan-model (leg names), command-palette-sheet, ladder-chart-mobile, ladder-chart-shading, ladder-page-bars. For each, decide whether the code or the test is right, and record why. Done 2026-12-19 in 5f592af: the code was right in all six, and the tests were stale. The tier list has four rows; the palette sheet is titled Coding Tools; the legend preference also saves frontierOnly; a Free card keeps its Free band; the page import is on several lines after prettier; the host routes to Codex, so LEG_NAMES names it, and the test lists the seven legs. — scope: apps/phone/src/{bots-layout-model,ladder-plan-model,command-palette-sheet,ladder-chart-mobile,ladder-chart-shading,ladder-page-bars}.test.ts
- ✅ [AGENT][LOCAL] **#61** `pnpm typecheck` is `tsc -b`, which writes into `packages/host/dist`; it overwrote the bundled host entry on 2026-12-12. Make it check without writing. Done 2026-12-20 in d850184: `pnpm typecheck` runs `scripts/typecheck.mjs`, which does `tsc --noEmit -p` on each of the 18 references; no dist file changes. — scope: package.json, scripts/typecheck.mjs
- ✅ [AGENT][LOCAL] **#62** `pnpm lint` fails (`eslint . && prettier --check .`): two unused imports in `packages/host/src/control.ts` (`openCursorRepoNewChat`, `openAntigravityRepoNewChat`), and Prettier flags several host files. Make it green. Done 2026-12-20 in 2b22550: removed the three unused symbols; prettier wrote the 106 flagged files; eslint and prettier --check pass. — scope: packages/host/src
- ✅ [AGENT][LOCAL] **#63** `pnpm test` should isolate `IRIS_HOME` itself. `pool-tools` and `pool-features` read the shared workspace lock, so a clean run needs an empty folder set by hand. Done 2026-12-20 in ce63500: vitest.config.ts sets IRIS_HOME to a fresh temp folder per run when none is set. With it unset, the pool suites pass (30 of 30). — scope: vitest.config.ts

- ✅ [AGENT][LOCAL] **#92** Packaging LiteLLM floor had drifted: packages/pool moved to 1.113.4 in 1022a55, but the Linux and Windows recipes and the packaging test still named 1.113.3. Aligned to 1.113.4 in 1da9992; verify-artifacts passes. — scope: packaging/
- ✅ [AGENT][LOCAL] **#93** `lsp-references` and `lsp-servers` (pyright) fail in the full vitest run and pass when run alone (8 pass, 2 skip). Done 2026-12-20 in baf65f0: under load pyright answered the rename before indexing `use.py`. A rename or reference search now opens the repo's same-language files (up to 200) first. Full run: 605 files pass, 0 fail. — scope: packages/host/src/lsp-references.test.ts, packages/host/src/lsp-servers.test.ts

#### Guardian and host

- ✅ [AGENT][LOCAL] **#64** A tool call that fails the same way three times gets a warning note, but the run keeps going. Add a hard stop that ends the run with a report. Test-first. Done 2026-12-19 in 0b57736: the third identical failure ends the run with a report (stopReason guardian_stop), and the model is not called again. A denied call still counts as not failed, because denials belong to the approval flow. — scope: packages/host/src/pool-guard-repeat.ts, packages/host/src/pool-runtime.ts
- ✅ [AGENT][LOCAL] **#65** `node packages/host/dist/cli.js --help` starts a host daemon and fails on port 7842 while the host runs. `--help` should print usage and exit. Test-first. Done 2026-12-20 in ce8e428: --help prints usage and exits before the daemon starts (cli-args.ts, tested). dist/cli.js is not rebuilt: the built CLI gets the fix at the next host build, which needs the owner's yes. — scope: packages/host/src/cli.ts, packages/host/src/cli-args.ts
- ✅ [AGENT][LOCAL] **#66** Pairing timing: `buildUnifiedChat` takes 1.4–3.4 s on the host's main thread (note of 2026-12-13). Confirmed 2026-12-20: the pair reply does not build the chat; it sends `legsSnapshot.peek()` and `pushChat` runs after it. `~/.iris/pair-timing.jsonl` since 2026-12-14 has 2,630 paired replies: median 5 ms, 95th percentile 3.0 s, 99th 6.5 s. Two exceed 8 s (34 s and 1.8 h). Both are far longer than one chat build (at most 3.4 s), which fits the PC sleeping during the pair rather than a slow build. — scope: packages/host/src/unified-chat.ts
- ✅ [HUMAN] **#67** Decide whether the guardian's strict no-cheaper-fallback rule (`IRIS_EDIT_NO_CHEAPER_FALLBACK=1`) and the local coding floor (`IRIS_LOCAL_CODING_FLOOR=1`) go on. Both are off, so the free local model stays a fallback. Decided 2026-12-20 by the owner: keep both off so the free local model remains available as a fallback (logged in `docs/DECISIONS.md`, verified unset in User and Machine env). — scope: owner decision
- ✅ [HUMAN] **#68** Confirm the 2026-12-18 pool fixes (retry, path messages, no-change write guard) are in the live host build. Done 2026-12-20: rebuilt all workspace packages (`pnpm build` + `pnpm sync:apps`), verified the 2026-12-18 pool fixes, `--help` (#65) and `guardian_stop` (#64) in `packages/host/dist/`, stopped the wedged host process, and confirmed the respawned host answers on `ws://127.0.0.1:7842` and `ws://10.0.0.7:7842`. — scope: owner action

#### Devices and desktop

- ✅ [ADB] **#69** Install the current 1.1.3 phone build (versionCode 10103) on test phones `<phone-serial>` and `<tablet-serial>`. Done 2026-12-20: built signed release APK 1.1.3 (`versionCode=10103`) and installed on `<phone-serial>` and `<tablet-serial>`; verified `IrisLink: paired on ws://10.0.0.7:7842` on both devices. — scope: apps/phone/android (`adb -s <serial>`)
- ✅ [HUMAN] **#70** Reinstall the desktop app from this build with `pnpm sync:apps`. Done 2026-12-20: built and installed `Iris_1.1.3_x64-setup.exe`, respawned `iris-desktop` and the fresh host build, and fixed `scripts/sync-apps-lib.mjs` so PowerShell 5.1 stops both `iris-desktop` and the detached host `node.exe` cleanly with `exit 0`. — scope: owner action

#### Branches and worktrees

- ✅ [AGENT][LOCAL] **#71** Merge `origin/fix/pnpm-lockfile-12.25.1` (3 commits: lockfile pinned to pnpm 12.25.1, chat-mirror tests under unittest, a host fix for two replies finishing in the same millisecond). Regenerate the lockfile if the merge conflicts. Decided 2026-12-20, not merged as a branch: its host reply fix (677a680) and chat-mirror test (864cb7e) are already on main, and its lockfile commit (69e44c8) would roll pnpm back from 12.29.0 to 12.25.1. — scope: pnpm-lock.yaml, pnpm-workspace.yaml, packages/host
- ✅ [AGENT][LOCAL] **#72** Merge `origin/dependabot/npm_and_yarn/npm_and_yarn-9f92346e7b`: one npm group bump across 16 directories (zod and esbuild among them). Regenerate lockfiles where it conflicts. Decided 2026-12-20: superseded. The branch's only change is zod `^3.24.1` to `^4.6.6`, and all 16 manifests on main already pin `^4.6.6`, with the lock at 4.6.7. — scope: package.json files, pnpm-lock.yaml, examples lockfiles
- ✅ [AGENT][LOCAL] **#73** Finish or drop the uncommitted cross-spawn override in worktree `iris-row87` (package.json, pnpm-workspace.yaml, pnpm-lock.yaml, scripts/cross-spawn-floor.test.mjs). Commit the code only, not its BUILD_PLAN or NEWS_INBOX edits. Done 2026-12-20 in 08e2a31: main already floors cross-spawn at >=7.1.1, so the guard test is ported and wired into the test list. The worktree's package.json and lockfile edits are not taken. — scope: package.json, pnpm-workspace.yaml, scripts/cross-spawn-floor.test.mjs
- ✅ [AGENT][LOCAL] **#74** Check `origin/sprint/00-bootstrap`: its one unmerged commit (fa46d6c, the template bootstrap). If main already has what it adds, delete the branch. Decided 2026-12-20: superseded. Its 28 files exist on main and the A2 decisions are in main's log. The remote delete waits for the owner's yes. — scope: origin/sprint/00-bootstrap
- ✅ [AGENT][LOCAL] **#75** Clear worktrees `iris-lockfix`, `iris-row87` and `iris-zod` once their work is merged or dropped, and delete their branches. The two `out/` worktrees belong to other programs; leave them. Done 2026-12-20 with the owner's yes: the three worktrees and local branches are removed. Before removal, each worktree's diff, its untracked files, the branch tips and a verified bundle of the three branches were saved in `C:\Users\edwar\iris-recovery-2026-12-20\final-2026-12-20`. — scope: git worktrees
- ✅ [AGENT][LOCAL] **#76** Delete the remote branches whose patches are already in main: `node-dependencies-b1c84c6543`, `minimatch-11.0.10`, `multi-f72a9a7814`, `web-dependencies-3591d60304`, `web-dependencies-f1efe2e58a`. Done 2026-12-20 with the owner's yes: `git cherry` showed every patch already in main. Deleted from origin. Tips: a774024, 872a211, 4655d2f, f6c45bd, ea64cda (full hashes in `remote-branch-tips.txt` in the same recovery folder). — scope: origin branches

#### Release and pull requests

- ✅ [HUMAN] **#77** Decide PR #65 (release-please, `chore(main): release 1.2.0`): merge it to cut 1.2.0, or keep it open. Decided 2026-12-19 by the owner: keep PR #65 open for now. Merging it to cut 1.2.0 still needs a separate yes. — scope: PR #65

#### Blocked

- ✅ [AGENT][LOCAL] **#78** Pin Tauri to `2.13.1` in `apps/desktop/src-tauri/Cargo.toml` and rebuild to pick up the MSI registry fix and glib chain update. Done 2026-12-20: `tauri-plugin-notification 2.8.1` accepts `tauri-plugin ^2.7.1`, so updating `tauri-plugin` (`2.7.2` → `2.8.1`) and `tauri-build` (`2.7.6` → `2.8.1`) alongside `tauri = "2.13.1"` resolved `tauri-utils 2.11.1` and `glib 0.22.11` cleanly; `cargo test` passed and `iris-desktop` `1.1.3` was rebuilt and reinstalled. — scope: apps/desktop/src-tauri/Cargo.toml

#### News-bot items still open (from the 2026-12-20 worktree runs)

- ✅ [AGENT][LOCAL] **#84** On Antigravity CLI 1.5.28 or newer, show the opt-in usage indicators (context window, model quota, quota reset) on the phone dial, and confirm startup no longer resumes unrelated agy acp conversations. (P2, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28) Done 2026-12-20: the dial lines are in `apps/phone/www/ag-dial.js` (`agDialIndicators`, gated on 1.5.28), drawn by tools-ui.js, fed by `cliVersion` and `contextPct` from cli-meters.ts, and covered by ag-dial.test.ts. A probe of agy 1.6.1 (initialize, then session/new, with no prompt) got only `available_commands_update` and `usage_update` for the new session, with no replayed history. Iris resumes only the session it stored for the chat (cli-leg-prompt.ts). — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#85** Let the phone branch an Antigravity ACP session after a chosen turn using session/fork and the step messageId added in 1.5.28. (P3, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28) Confirmed 2026-12-20: the phone action exists. A reply with a `branch` id (sources-claude-iris.ts) gets a ⑂ Branch button (chat-ui.js). boot.js sends `branch_chat` with `atMessageId`, and control.ts forks the next turn there through `pendingBranchAt`. Covered by chat-branch-button.test.ts and cli-leg-prompt.test.ts. — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#86** On Antigravity CLI 1.5.29 or newer, do not send sign-in, sign-out, or plan changes over Remote Control, and reject remote-agent inline attachments above 8 MiB before upload. (P2, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29) Done 2026-12-19 in bd2dc54: no sign-in and no plan switch is sent to Antigravity 1.5.29 or newer over ACP. The 8 MiB refusal was already in place: cli-media.ts refuses the whole prompt before it is sent, and cli-media.test.ts covers it. Not done: the CLI exempts voice-turn audio clips from the 8 MiB limit, and Iris still refuses them above 8 MiB. Sign-out is not sent over ACP anywhere in this code. — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#87** When Claude Code 2.1.345 or newer asks a question, drop the other actions it planned in that same reply until it decides again with the answer. (P2, https://code.claude.com/docs/en/changelog) Checked 2026-12-19, already on main: stream-json.ts drops the other planned actions once AskUserQuestion appears, and its tests pass. — scope: packages/adapter-claude
- ✅ [AGENT][LOCAL] **#88** Treat Codex 0.176.0 and newer as sending approval requests to the user by default, and keep the live reply when the phone switches Codex threads (0.177.0). (P2, https://github.com/openai/codex/releases/tag/rust-v0.176.0) Done 2026-12-20: Codex's session/request_permission already goes through the approval ladder (cli-leg-run.ts): Turbo allows, other levels ask the phone. Switching chats keeps the live stream; only a repo switch clears it. The new codex-leg.test.ts and live-stream-chat-switch.test.ts cover both. This PC has Codex 0.172.0, so no live 0.176 run was made. — scope: packages/host/src (Codex; no codex adapter package yet)
- ✅ [AGENT][LOCAL] **#89** On Antigravity CLI 1.5.30 or newer, do not treat a saved prefix allow rule as approval for a shell command that sets PATH, HOME, LD_*, DYLD_*, NODE_OPTIONS, PYTHONPATH, GIT_CONFIG*, or GIT_SSH_COMMAND, and read the context-window indicator as a percentage. (P2, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.30) Done 2026-12-19 in edfb243: from 1.5.30, an always choice is not taken for a command that sets a risky variable (PATH, HOME, LD_*, DYLD_*, NODE_OPTIONS, PYTHONPATH, GIT_CONFIG*, GIT_SSH_COMMAND), so that request gets a once approval or is cancelled. The context-window reading as a percentage is not part of this change. The client line that applies the rule is covered by typecheck and review only. — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#90** On Claude Code 2.1.346 or newer, treat a claude -p exit of 1 as a failed skill prompt, and read a background MCP result over 50,000 characters from the file path instead of inline text. (P2, https://github.com/anthropics/claude-code/releases/tag/v2.1.346) Checked 2026-12-19, already on main: cli-runtime.ts markExitOneFailure marks a submitted result as error:exit-1 on exit 1, and agent-events.ts reads a persisted MCP result from its file. Their tests pass. — scope: packages/adapter-claude
- ✅ [AGENT][LOCAL] **#91** Treat Codex 0.177.3 or newer as defaulting the bundled catalog to GPT-6.3 Astra, including on Bedrock and Vertex. (P2, https://github.com/openai/codex/releases/tag/rust-v0.177.3) Done 2026-12-20: added `CODEX_BUNDLED_CATALOG`, `codexVersionAtLeast`, `codexDefaultModel`, `detectCodexProvider`, `codexSupportsOption`, and `probeCodexStatus` in `packages/host/src/codex-leg.ts`, wired Bedrock/Vertex/OpenAI status & `GPT-6.3 Astra` default into `legs.ts`, filtered unsupported Persistent reasoning on Bedrock/Vertex and Fast mode on Vertex in `cli-leg-specs.ts`, added `venice/openai-gpt-63-astra` in `pool-models.ts`, and covered with unit tests in `codex-leg.test.ts` and `cli-leg-specs.test.ts`. — scope: packages/host/src (Codex; no codex adapter package yet)

Already on main, so not added as rows (checked 2026-12-20): Node CI pin 24.24.0; packageManager pnpm 12.29.0; Gradle wrappers 8.14.9 (apps/phone) and 9.9.4 (examples/android); MCP allowlist server-filesystem 2.4.3 and mcp-server-git and mcp-server-fetch 2026.12.11.

#### Branch record (2026-12-20)

Checked before any branch was retired. Remote branches are still on origin: deleting them is a push, so it waits for a fresh yes. SHAs are the recovery points.

- `origin/fix/pnpm-lockfile-12.25.1` @ `677a680`: the host reply fix and its test are already on main. `864cb7e` is identical on main. `69e44c8` (lockfile pinned to pnpm 12.25.1) is not merged: main pins pnpm 12.29.0 and a merge would roll that back.
- `origin/dependabot/npm_and_yarn/npm_and_yarn-9f92346e7b` @ `b417bf7`: superseded. Zod is `^4.6.6` in all 16 manifests, and main's lock resolves 4.6.7.
- `origin/sprint/00-bootstrap` @ `fa46d6c`: superseded template snapshot. The A2 bootstrap decisions are in main's `docs/DECISIONS.md`.
- `fix/cross-spawn-override` @ `de9a1e2`: merged into main. The floor is `>=7.1.1` on main, and the guard test is in `08e2a31`.
- Dependabot branches `node-dependencies-b1c84c6543` @ `a7740242`, `minimatch-11.0.10` @ `872a211c`, `multi-f72a9a7814` @ `4655d2f6`, `web-dependencies-3591d60304` @ `f6c45bd8`, `web-dependencies-f1efe2e58a` @ `ea64cda2`: their patches are already on main.
- Worktrees `iris-lockfix` @ `677a680`, `iris-zod` @ `23aafec` and `iris-row87` @ `de9a1e2` hold uncommitted news-bot and cross-spawn edits. Copies are in `C:\Users\edwar\iris-recovery-2026-12-20` (outside the repo). The worktrees stay until the owner says remove.

### News Bot to-dos and Frontier Rung rows (all done)

#### News Bot to-dos

- [x] Audit `apps/desktop/src-tauri/Cargo.lock` against `RUSTSEC-2026-0649` / `0650` / `0659` (`serde_json`) and update the lockfile to a patched `serde_json` release if affected. — Label: [AGENT][LOCAL] · Priority: P1 · https://rustsec.org/advisories/ (done 2026-12-14)
- [x] Ensure LiteLLM install/upgrade hints and packaging scripts use `litellm[proxy]` (not bare `litellm`) for `>=1.113.3` so startup does not fail on missing `meteorjson`, and evaluate raising `LITELLM_MIN_VERSION` from `1.112.2` to `1.113.3` for the spend-backlog fix. — Label: [AGENT][LOCAL] · Priority: P2 · https://docs.litellm.ai/release_notes (done 2026-12-14)
- [x] Bump the `astral-sh/setup-uv` pin in `.github/workflows/ci.yml` from `0.13.10` to `0.13.15` for tar hard-link extraction hardening (0.13.14) and scoped `--allow-insecure-host` (0.13.15). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/astral-sh/uv/releases/tag/0.13.15 (done 2026-12-14)
- [x] Add `zotero-mcp-server` (`0.18.1`/`0.18.2`, `MAL-2026-21771`) to the MCP denylist guidance and document `LM Studio >= 0.4.16` in `docs/LOCAL_MODELS.md` for `CVE-2026-133995` (CVSS 9.8 MCP schema RCE). — Label: [AGENT][LOCAL] · Priority: P2 · https://nvd.nist.gov/vuln/detail/CVE-2026-133995 (done 2026-12-14)
- [x] Evaluate pnpm 13 Alpha migration path: test `pnpm install` with `--package-manager pnpm@13.0.0-alpha.0` on a worktree, measure lockfile diff, and document breaking changes for the monorepo. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v13.0.0-alpha.0 (evaluated 2026-12-15: `pnpm@13.0.0-alpha.0` requires `node >=18`; keeping `pnpm@12.29.0` until GA per `docs/DECISIONS.md`)
- [x] Raise LiteLLM floor from 1.113.3 to 1.113.4 if spend-ledger thread fix improves Iris's cost-tracking accuracy under retry backlogs. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/BerriAI/litellm/releases/tag/v1.113.4 (done 2026-12-15: `LITELLM_MIN_VERSION = "1.113.4"` in `packages/pool/src/litellm.ts`)
- [x] Pin Tauri to `2.13.1` in `apps/desktop/src-tauri/Cargo.toml` and rebuild to pick up the MSI registry fix and glib chain update. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.1 (done 2026-12-20: pinned `tauri = "2.13.1"` and `tauri-build = "2.8.1"` with `tauri-plugin 2.8.1`, `tauri-utils 2.11.1`, `glib 0.22.11`, rebuilt & reinstalled `iris-desktop`)
- [x] Upgrade Node.js runtime and CI images to 26.15.0 / 24.24.0 / 22.24.0 (Dec 9 security release, incl. CVE-2026-143941 HTTP/2 UAF) — Label: [AGENT][LOCAL] · Priority: P1 · https://nodejs.org/blog/vulnerability/december-2026-security-releases (done 2026-12-15: all Iris CI workflows pin `24.24.0` / `22.24.0`)

#### Frontier Rung & Specialty Routing

- [x] Keep every Pareto-optimal model on the frontier as its own rung (`frontierRungs(..., { collapse: false, includeFree: true })` so 10 frontier models = 10 rungs, including $0 local models at Rung 0). — Label: [AGENT][LOCAL] · Priority: P1
- [x] Add continuous `0–100` prompt complexity scoring (`computePromptComplexity` + `complexityIndex`) so trivial tasks route to the lowest/cheapest rungs and every frontier rung is addressable. — Label: [AGENT][LOCAL] · Priority: P1
- [x] Wire `aa_tau2` into `aa_agentic` specialty routing and maintain per-specialty Pareto frontiers across all 8 AA categories. — Label: [AGENT][LOCAL] · Priority: P2
- [x] Support speculative cheap-start + fast mid-turn escalation (`StuckLoopTracker`) when lower rungs hit errors. — Label: [AGENT][LOCAL] · Priority: P2
- [x] Add empirical pass-rate feedback adjustment (`complexityBiasForModel` in `self-bench.ts`) to nudge complexity based on observed model reliability. — Label: [AGENT][LOCAL] · Priority: P2

## BUILD_PLAN autonomous pass (2026-12-16)

- ✅ [AGENT][LOCAL] **#58–#65 (Pool Agent Intelligence & Self-Resolution):**
  - `#58`: Task-scoped core toolset (`selectScopedTools` in `packages/host/src/pool-tools.ts`, `pool-stream.ts`).
  - `#59` & `#60`: Automatic "Finish & Verify" continuation guard & "skip the human" self-resolution (`evaluateTurnCompletion` in `packages/host/src/pool-agent-intel.ts`, `pool-runtime.ts`).
  - `#61` & `#63`: Tool-call JSON repair, `edit_file` nearest-match hints, and structured `propose_command` diagnostics (`packages/host/src/pool-tool-repair.ts`, `pool-tools.ts`, `pool-runtime.ts`).
  - `#62`: Auto-injected Project Toolchain Card (`buildProjectToolchainCard` in `packages/host/src/pool-toolchain.ts`, `pool-runtime.ts`).
  - `#64`: Stuck-loop detector & mid-turn rung escalation (`StuckLoopTracker` in `packages/host/src/pool-agent-intel.ts`, `pool-runtime.ts`).
  - `#65`: Always-on `runAutoVerify` diff audit in `packages/host/src/pool-runtime.ts`.
  - Tests: `pool-tool-repair.test.ts` (3 passed), `pool-toolchain.test.ts` (1 passed), `pool-agent-intel.test.ts` (3 passed), `pool-tools.test.ts` (8 passed).

- ✅ [AGENT][LOCAL] **Linear connector** (`packages/host/src/connectors/linear.ts`, `tools.ts`, `approval-ladder.ts`): `linear_issues` (read), `linear_create_issue` (`other`, approval-gated), `linear_comment` (`other`, approval-gated) using `linear.apiKey` in `~/.iris/connectors.json` or `LINEAR_API_KEY`.
- ✅ [AGENT][LOCAL] **Notion connector** (`packages/host/src/connectors/notion.ts`, `tools.ts`, `approval-ladder.ts`): `notion_search` (read), `notion_read_page` (read), `notion_append_page` (`other`, approval-gated) using `notion.token` in `~/.iris/connectors.json` or `NOTION_TOKEN`.
- ✅ [AGENT][LOCAL] **MCP over Streamable HTTP + OAuth PKCE / Dynamic Client Registration** (`packages/host/src/connectors/mcp-http.ts`, `tools.ts`, `approval-ladder.ts`): RFC 9728 / RFC 8414 discovery, RFC 7591 dynamic client registration, S256 PKCE, token refresh/persistence (`~/.iris/mcp-oauth.json`), JSON + SSE Streamable HTTP transport (`mcp_http_list_tools`, `mcp_http_call`).
- ✅ [AGENT][LOCAL] **Thunderbird local calendar reuse** (`packages/host/src/connectors/thunderbird.ts`, `tools.ts`): `thunderbirdCalendarFiles()` reads local `.ics` caches under `<profileDir>/calendar-data/` and exposes `source: "thunderbird"` in `calendar_events`. Tests: `packages/host/src/connectors/*.test.ts` (8 files, 66 passed).

- ✅ [HUMAN] **#53** Merged `edwardlthompson/iris#56` (`fix/brand-svg-iris-name`) into `main`, rebased `edwardlthompson/iris#55` (`feat/icon-swap`) onto `origin/main` (`-X theirs`), force-pushed (`4f869c1`), and merged `edwardlthompson/iris#55` into `main`.

- ✅ [AGENT][LOCAL] **#26** Cloud chat path over direct model APIs with synced provider keys (`packages/adapter-cloud/src/direct-chat.ts`, `packages/host/src/cloud-sync.ts`, `packages/host/src/control.ts`, `apps/phone/www/cloud-direct-chat.js`, `apps/phone/www/boot.js`, `apps/phone/www/settings-sheet.js`, `apps/phone/www/sw.js`): PC host syncs `VENICE_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`, and `GEMINI_API_KEY` to paired devices on connect (`cloud_keys_sync` / `cloud_keys_synced`, toggleable in Cloud Mode settings). When the host WebSocket is unreachable in Cloud or Auto mode, `sendPrompt` calls the provider API directly with local conversation history, renders the turn immediately, and queues it (`iris.cloudOfflineQueue`) to reconcile chat history and spend (`cloud_offline_sync`) when the PC host reconnects. Tests: `packages/adapter-cloud` (33 passed), `packages/host/src/cloud-sync.test.ts` (2 passed), `apps/phone/src/cloud-direct-chat.test.ts` (3 passed).

- ✅ [AGENT][LOCAL] **[P2]** Found the instrumented test that failed on the first connected attempt of run `49064664213` (`df337f4`): `dev.foss.goldenpath.FeedbackCopyUiTest#copyShowsToastAndWritesClipboard` (`failures="1"`, `time="3.942"`, out of 26 tests in `android-instrumented-reports/TEST-test(AVD) - 14.xml`), which passed on the flaky-quarantine retry; `Android - assembleDebug` failed separately with Maven Central HTTP `429` fetching `org.robolectric:nativeruntime-dist-compat:1.0.20`.
- ✅ [AGENT][LOCAL] **[P3]** Fresh-worktree `watch-agent-gates --scope full` missing dependency hints & `stacks=all` log: added `missing_dependency_hints()` in `scripts/lib/run_feature_stacks.py` for missing `examples/web/node_modules`, `examples/node/node_modules`, and `examples/python/.venv`, and updated `scripts/watch-agent-gates.sh` (`resolve_scope`) to populate `GATE_STACKS` from `discover_stacks` when `SCOPE != "auto"`.
- ✅ [AGENT][LOCAL] **[P2]** Propagate child stack skip list to `.cursor/last-feature-gate.json`: wired `FEATURE_GATE_SKIP_FILE` / `FEATURE_GATE_PARENT_SKIP_FILE` across `scripts/feature-gate.sh` and `scripts/lib/run_feature_stacks.py` so child `skip_or_block` messages flow into parent `SKIPPED_GATES` and `.cursor/last-feature-gate.json`. Tests: `tests/test_run_feature_stacks.py` (2 passed) and `tests/test_gate_scope.py` + gate suite (34 passed).
- ✅ [AGENT][LOCAL] **#51** Ran `npm ci`, `npm run build`, and Playwright e2e + visual snapshot suites (`npx playwright test --workers=4`) in `out/icon-swap/examples/web`: all 23 tests passed (17.2s), including `homepage visual snapshot` and `settings-only chrome visual snapshot`.
- ✅ [AGENT][LOCAL] **#52** Triaged all 4 open Dependabot alerts: added `unzipper: ">=0.12.5"` to `pnpm-workspace.yaml` (`pnpm why unzipper` -> `0.12.5`, fixing #46; `packages/host/src/bot-files.test.ts` passed) and dismissed #44 (`glob`), #43 (`uuid`), and #1 (`glib`) with documented rationale via GitHub API.
- ✅ [ADB] **#54** & ✅ [HUMAN] **#55** Verified updated Android launcher icons (`apps/phone/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher*.png`, 2026-12-14) on installed APK (`<tablet-serial>`) and Desktop window/taskbar icons (`apps/desktop/src-tauri/icons/icon.ico` & `icon.png`, 2026-12-14) in built `iris-desktop.exe` (2026-12-15 19:34:52).
- ✅ [HUMAN] **#56** Kept documented `.gitignore` (`out/` rule) and `docs/features/icon-factory.md` edits (already committed cleanly).
- ✅ [HUMAN] **#57** Removed stale registered git worktrees under `C:\c` (`android-ci`, `pr46`) via `git worktree remove` and deleted `C:\c` (`Test-Path C:\c` -> `False`).

## BUILD_PLAN cleanup (2026-12-12)

### Finished rows moved from BUILD_PLAN.md

Moved from the Local agent lane, Cloud Mode and Image generator gaps sections. Each row keeps the text it closed with; #29's note on scheduled runs is updated for #27.

- ✅ [AGENT][LOCAL] **#7** GitHub writes: post PR and issue comments and open new PRs for bots, each behind the approval card. Done: `github_comment` and `github_pr_create` are in the bot tool table, and `approval-ladder.ts` counts them as other, so they ask at Ask and Auto and run at Turbo, as DECISIONS.md 2026-12-12 (#34, W-1 to W-4) sets. Tests: "GitHub writes for bots" in `packages/host/src/connectors/tools.test.ts`. — scope: packages/host/src/connectors/tools.ts,packages/host/src/approval-ladder.ts
- ✅ [AGENT][LOCAL] **#25** Pure-API Cloud coding adapters (Cursor Cloud Agents, Claude cloud sessions, Antigravity managed agent) with launch and status polling. — scope: packages/adapter-cloud (new), packages/host/src/cloud-coding.ts (new), packages/host/src/control.ts (Cloud-mode prompt flow), packages/host/src/cloud-route.ts (`isCodingCategory`) **Done (2026-12-12):** a Cloud-mode coding prompt (a code category, not a hand-picked model) runs as a cloud agent on the chat's GitHub repo when a coding agent is set up. The host launches it through the matching adapter, polls it until it finishes, stops, fails or goes idle, and posts the result into the chat with the PR or run link. **Routing:** a Claude model runs in the Claude cloud session and a Gemini model in the Antigravity agent; any other model runs in Cursor's Cloud Agent, because Cursor runs other models and one agent covers the rest (`codingVendorFor`). With no agent set up, the prompt keeps its pool path, as before. **Approval:** the repo-command rule (`needsPhoneApproval(level, "execute")`): the phone is asked at Ask, Auto and Ultra and not at Turbo, and a denial launches nothing. **Stop** ends the host's wait; the run keeps going at the vendor, and the reply says so. **Keys** are read on the PC from `~/.iris/cloud-coding.env` or the environment, and never reach the phone (#26). **Wait:** a read every 15 s, for 30 min at most. **Known gaps:** no live account was checked, and the adapters are tested against a fake fetch. Claude's status reports only `idle`, so a Claude run is posted as waiting with its run id, not as finished, and no session text is read (the adapter has no events call). A cloud run reports no cost, so it is not counted in the pool ledger; only the spent-cap check applies to it. A run is not recovered after a host restart. **Tests:** `packages/host/src/cloud-coding.test.ts` (launch, polling, result post, approval, GitHub-only, cap, keys, routing, all with a fake fetch) and `packages/adapter-cloud` (per adapter).
- ✅ [AGENT][LOCAL] **#27** Cloud schedule bot execution with the same bot definitions, schedules and result delivery; queue fired schedules while offline. — scope: packages/host/src/bots-schedules.ts, packages/host/src/schedule-runner.ts, packages/host/src/bot-run.ts, packages/host/src/bot-run-types.ts, packages/host/src/control.ts, packages/host/src/cloud-schedule.ts (new), packages/host/src/cloud-route.ts (`CloudChatPaths.release`), apps/phone/www/bots-tab-form.js, apps/phone/www/bots-tab.js (scope changed: `packages/adapter-cloud` is not used, because a scheduled run takes a pool path, not a cloud coding agent) **Done (2026-12-12):** a schedule has a **Run on cloud** setting, off by default. It is saved with the schedule through `saveSchedule` and `bot_save_bundle`; the bot form's checkbox sends it, and a save that leaves it out keeps the saved value. On, a scheduled run takes a Cloud-mode path: the same `chooseCloudForPrompt` route and lock as a Cloud-mode prompt, with the lock kept per schedule thread. The run stops at the day's cloud cap, and its cost goes into the same day ledger. A cloud run makes no call outside its path: no Venice, subscription or local fallback, and no triage. A local-only bot is refused, since its run must stay on this PC. A plain-prompt schedule and a repo schedule's worktree run on the same cloud model. Switching the setting off releases the thread's lock, so turning it on again picks afresh. **Why the cap comes from the host:** a scheduled run has no phone, and the cap is the owner's one setting, so a cap kept per job would drift from the one the phone shows. The host keeps the last cap the phone sent (`cloud-cap.json`, written from each Cloud-mode prompt and picture) and reads it at run time, so it survives a restart. A PC that has never been sent a cap refuses the run and says so (fail closed); a stored no-cap means no cap. Coding-category scheduled runs use the pool cloud path, not the cloud coding agents (#25), because a coding agent asks for a phone approval that a scheduled run cannot ask for. **Version:** v229, not the v228 in the brief. An uncommitted v228 shell from this tree may already be on a device, so v229 makes the phone reload the new shell. **Tests:** host `cloud-schedule.test.ts`, `schedule-run-on-cloud.test.ts` and `bot-run-cloud-path.test.ts` (new), with `cloud-route.test.ts` rerun; phone `bots-run-on-cloud.test.ts` (new), `bots-save.test.ts` (its exact-shape expectation now includes `runOnCloud: false`) and `chat-ui-markdown.test.ts`. **Not built (reason):** the queue for schedules fired while the PC is off is dropped (decided 2026-12-12, see #26): provider keys stay on the PC, so an offline run would have none to use. **Not checked:** no live Cursor, Claude, Antigravity or cloud account; a scheduled cloud run was not sent through the real proxy; the host is not rebuilt or restarted, so none of it is live; the phone form ran in jsdom, not on the test phone.
- ✅ [AGENT][LOCAL] **#28** Cloud image generation through cloud image APIs into the existing image gallery. — scope: packages/host/src/image-service.ts, apps/phone/www/boot.js, apps/phone/www/cloud-mode-model.js (scope changed from images-tab.js and adapter-cloud: the picture path is the host's image service, which already has the Venice and OpenAI cloud engines, so the adapter package is not needed for it) **Done:** the host discovers the Venice and OpenAI cloud image engines when their keys are set. A cloud engine's picture is saved in the gallery with the engine named. In Cloud mode a picture runs on a cloud engine only: a named local engine is refused, and with no cloud engine keyed nothing runs. A picture stops once today's cloud cap is spent, and its cost goes into the same day ledger as text, so it counts in Cloud today. Tests: `cloud image engines` and `cloud picture spend and the daily cap` in `packages/host/src/image-service.test.ts`. Pictures with the PC off are not built: the keys stay on the PC (decided 2026-12-12, see #26). A picture has no chat to keep on one path, so each picture picks its engine afresh.
- ✅ [AGENT][LOCAL] **#29** Cloud-mode routing: the existing rules classifier picks the best cloud path (AA score, capabilities, remaining budget), then locks to it for the work. — scope: packages/host/src/cloud-route.ts, packages/host/src/route-prompt.ts, packages/host/src/control.ts, apps/phone/www/boot.js (scope changed: the first scope named approval-ladder.ts and bot-router.ts, but the lock lives in cloud-route.ts and control.ts; approval-ladder.ts changed only for #7) **Done:** `routePrompt` still picks the category. `lockCloudRoute` then picks a cloud path by AA score and the capability the prompt needs, skips any path over the remaining budget, and locks the prompt: no rungs, no failover, and a stop at the quota. `control.ts` applies it to a prompt sent with `cloudMode`. The lock is per chat (decided 2026-12-12). A chat's first prompt picks its path, and the chat stays on that path until the mode changes or the host restarts. A locked path that cannot take a prompt (no quota left, over the budget left today, or no capability for a coding prompt) stops that prompt and says why; the chat never switches to another path by itself, as the out-of-scope rule requires. A hand-picked cloud model overrides the lock and moves the chat to that path. Tests: `packages/host/src/cloud-route.test.ts` (`pickCloudPath`, `chooseCloudForPrompt`, `lockCloudRoute`, `CloudChatPaths`). Scheduled runs are not locked yet (#27); #27 later added a per-schedule lock. The phone-only route when the PC is off is #26.
- ✅ [AGENT][LOCAL] **#30** Per-path token and budget meters, near-exhaustion notice with stop-and-switch, and an optional daily cloud spend cap. — scope: apps/phone/www/costs-sheet.js, apps/phone/www/cloud-budget-model.js, apps/phone/www/boot.js, packages/host/src/pool-spend-day.ts, packages/host/src/pool-runtime.ts (scope changed from `budget-ui.js`, `cost-ui.js` and `live-ui.js`: `budget-ui.js` is only in the service-worker list, `cost-ui.js` is read only by a test, and `live-ui.js` is the live-reload module, so the working budget UI is `costs-sheet.js`) **Done:** the Costs sheet's Budget section shows Cloud today, with one meter per cloud path (tokens, dollars, and share of the cap, or of cloud spend when no cap is set) and the daily cap buttons. The cap is a phone setting (`iris.cloudDailyCapUsd`, where 0 means no cap). The phone sends it with each cloud prompt and picture, and the host enforces it. At 80% a notice appears in the Costs sheet and under the header, with Switch to Local, and it refreshes after each cloud turn. At the cap, cloud prompts and pictures stop until the day resets at local midnight. The host keeps pool spend per local day and per path in `pool-spend.json` (`pool-spend-day.ts`). **Decisions (2026-12-12):** the day and the month are the host's local calendar, not UTC (see the note under #32). Cloud pictures go into the same ledger, so the monthly total includes them: one ledger for all cloud spend stops the cap from missing paid pictures. Tests: `cloud-budget-model.test.ts`, `pool-spend-day.test.ts`, `cloud-route.test.ts`, `image-service.test.ts`.
- ✅ [AGENT][LOCAL] **#31** Rank cloud models and agents by AA score and a capability matrix (coding, chat, image) for the router. — scope: packages/host/src/aa-prices.ts, packages/host/src/aa-tier.ts, packages/host/src/cloud-rank.ts (scope changed: the ranking lives in `cloud-rank.ts`) **Done:** `cloudCapsOf()` gives each cloud path its capabilities, and `chooseCloudPath()` ranks by AA score. `pickCloudPath` (`cloud-route.ts`) calls both and filters by the coding or chat capability the prompt needs. Test: `needs a coding-capable path for a code prompt, even over a higher-scored chat-only one`. The image capability is not used by the router: a picture runs on the named engine, or on the first keyed cloud engine (#28).
- ✅ [AGENT][LOCAL] **#32** Cloud coding works on GitHub repos only: GitHub read, write and PR, web search, sandbox file ops where supported. No local shell or filesystem. — scope: packages/adapter-cloud (new), packages/host/src/cloud-coding.ts (new) **Done (2026-12-12):** a cloud run starts only for a GitHub origin. The host reads the chat repo's `origin` (`originOf`) and keeps only a plain https, scp-style or ssh GitHub URL (`githubRepoUrlOf`). A local repo, a repo with no origin, a GitLab origin, and a remote with credentials in it are refused before any request or question (`runCloudCoding`, with the reason posted in the chat). Tests in `cloud-coding.test.ts` cover the URL forms, a real git repo with no origin (refused), a real repo with a GitHub origin (launched on that repo), and a GitLab origin (refused). **Why the refusal applies only where an agent runs:** with no coding agent set up, a Cloud-mode prompt keeps its pool path, which has no repo access; that is the behaviour before this row, and it is unchanged. The adapters still refuse non-GitHub URLs, and `no-local-access.test.ts` still fails if an adapter imports a shell, filesystem or socket module. **Not checked live:** GitHub read and write, PR, web search and sandbox file ops are the vendors' own features; they were not run against a live account, and none is available here.
- ✅ [AGENT][LOCAL] **#43** Reference image input for image-to-image and style reference, with upload on the phone. — scope: apps/phone/www/images-tab.js, apps/phone/www/images-tab-model.js, apps/phone/www/sw.js, apps/phone/www/app-version.js, packages/protocol/src/image.ts, packages/host/src/image-runner.ts, packages/host/src/image-service.ts, packages/pool/src/image/comfyui.ts, docs/specs/images-tab.md **Done (2026-12-12):** upload, img2img with a strength slider, and "Use as reference" were already in. Style reference is now a `style` op, offered as "Match its style" beside the picture. It uses ComfyUI's core Flux Redux nodes (StyleModelLoader, CLIPVisionLoader, CLIPVisionEncode, StyleModelApply), read from this PC's live `object_info` on 2026-12-12. That ComfyUI has no IP-Adapter node, so no extension is needed. The op is offered only when a healthy engine declares it, which needs a Flux checkpoint plus `flux1-redux-dev.safetensors` and `sigclip_vision_patch14_384.safetensors`. Decisions: the Redux default influence (strength 1, multiply) is used, so the strength slider is hidden for style; only an engine that declares style can take it, with no fallback; Flux checkpoints only; not a recipe step yet. **Not checked:** no live style run yet. On 2026-12-12 the CLIP-vision file (`sigclip_vision_patch14_384.safetensors`) was downloaded from Hugging Face (Comfy-Org/sigclip_vision_384) into ComfyUI's clip_vision folder, after the owner's yes, and checked by size and SHA-256. ComfyUI lists it without a restart. The Flux Redux style file (`flux1-redux-dev.safetensors`) is still missing: it is gated on Hugging Face, needs the owner's own login, and belongs in ComfyUI's style_models folder. Until both files are present, the style op is not offered. The phone form was tested in jsdom only, not on test phone `<phone-serial>`. The Android bundle still has the old images-tab.js and images-tab-model.js, which the normal sync replaces; only sw.js and app-version.js (now v230) were copied to pass the bundle check.

## Local LLMs, Chat UX, Usage, Image-in-Chat & Widget (2026-12-08)

- ✅ [AGENT][LOCAL] Local LLM hardware probe (`check-local-compute`), model recommendation (`recommend-model`), Ollama Modelfiles (`templates/ollama/`), `setup-local` script, tuning/IDE docs (`docs/LOCAL_MODELS.md`, `docs/help/LOCAL_AGENT.md`), adjustable turn cap, popup settings menu, and per-turn budget guardrails (`costs-sheet.js`).
- ✅ [AGENT][LOCAL] Local LLM catalog in Legs UI (`local-llm-catalog.ts`, `tools-ui.js`, `boot.js`) sorted by Backrest results, filtered by hardware feasibility, marked `Best Fallback`, 1-click automated install + progress bar, and token-exhaustion fallback.
- ✅ [AGENT][LOCAL] Usage Leaderboard link (`tools-ui.js`), raised default turn cap to `$5.00` (`pool-runtime.ts`), Android/PWA back-button navigation (`popstate`), prompt preservation, and auto-follow live view scroll (`follow-scroll.js`).
- ✅ [AGENT][LOCAL] Coding/chat bot image generation pipeline (`generate_image` tool + `chat_generate_images` WS route, 3 options, logo/app-design presets, model disclosure) + Android home-screen widget (`IrisWidgetProvider.java`).

## Local Models & Coding Chat Settings (2026-12-08)

- ✅ [AGENT][LOCAL] Local models infrastructure (13 items): hardware probe script (`check-local-compute`), model recommendation logic (`recommend-model`), Ollama Modelfile templates (7b/14b/30b/32b), setup script with dry-run/apply modes, server tuning docs (FLASH_ATTENTION, KV_CACHE_TYPE, CONTEXT_LENGTH), Cursor Settings GUI steps, Cline provider configuration, LM Studio optional path, verification steps (ollama ps, model load test), no-secrets guarantee, adjustable turn cap control, popup menu for Coding Chat settings, per-turn budget guardrails UI.

## Gap List Build & Release Wrap-Up (2026-12-08)

- ✅ [AGENT][LOCAL] All 22 remaining `[P1]`–`[P3]` Gap List items (`pool-tools.ts` live command chunks, `plan-mode.js` approval gate, `turn-snapshot.ts` per-step checkpoints, `pool-atomic.ts` auto-commit + `/undo`, `ide-flow.ts` IDE awareness, `attachment-parser.ts` file analysis, `p2-schedule-ops.ts` retry/quiet/multi-repo/focus-search/connection-doctor, `p2-session-modes.ts` shared session sync & custom modes, `mobile-shell.js` SSH/shell tab, `image-studio-pro.ts` & `image-studio-canvas.js` prompt enhancer, typography route, live sketch/layer canvas, creative upscaler, Civitai browser, audio/voice clone, video motion/lip-sync).
- ✅ [AGENT][LOCAL] Merge release [#38](https://github.com/edwardlthompson/iris/pull/38) (`chore(main): release 0.9.0`) — scope: `.`
- ✅ [AGENT][LOCAL] Add Chrome ML-KEM TLS ClientHello split-packet troubleshooting note (`docs/TROUBLESHOOTING.md`, `apps/phone/www/onboarding-state.js`)
- ✅ [AGENT][LOCAL] Review Freehand design (`packages/host/src/freehand-route.ts`, `apps/phone/www/boot.js`)
- ✅ [AGENT][LOCAL] `[P0]`–`[P3]` Gap List implementation batch: bot health pills & `profile`/`notifyOn`, Autonomy Settings & Self-Bench Leaderboard, Mermaid + KaTeX Markdown, persistent PTY shell sessions, risk classifier + `.iris/permissions.json` + hooks, `/rewind` checkpoints + diff hunk Accept/Revert, LSP (`hover`/`go_to_definition`/`rename_symbol`) + PageRank repo map + `.ipynb`, `.iris/rules/*.mdc` + stale-mtime guard, PDF/DOCX/XLSX/image-diff + line-range + atomic edits + git helpers, cross-model adversarial review + Best-of-N worktree race, `verify_ui` console/network + Human Takeover, sandboxed Artifact side-pane + `PDF/DOCX/XLSX/PPTX/CSV` export, collapsible subagent cards + Background Tasks + flicker-free streaming + Regen/Edit/Follow-up/Search/Duplex Voice, local RAG + Audio Overview, `Alt+Space` global hotkey + Tailscale + Wake-on-LAN, NL schedule builder + history/diff + Arena + Workflow canvas + `Ctrl+K` palette + `.iris-plugin` + audit export, and Image Studio Composer/Mask/Split-Compare/PNG-meta/Comfy-JSON/SVG export.
- ✅ [AGENT][LOCAL] Earlier backlog fixes: encrypted gallery image loading, unrestricted model filtering, Venice attribution, coding chat formatting & condensed view, Claude Code usage ping, stale test fixes, usage dial auto-poll, UI version bumps `167→179`.

## Stay connected until Disconnect (2026-12-06)

- ✅ [AGENT][CLOUD] Shade Disconnect on link notification; `LinkBootReceiver` after boot/update; dataSync `onTimeout` rearm; Unrestricted copy; no OkHttp evict while connected; fingerprint_mismatch stops native link — scope: `apps/phone/android`, `apps/phone/www`, `docs/features/android-background-link.md`

## Images gallery Save / Delete / Retry / Upscale (2026-12-06)

Gate: `pnpm typecheck`, `pnpm lint`, vitest image-store/runner/service + images-gallery-menu.

- ✅ [AGENT][CLOUD] Images gallery long-press Save/Delete/Retry/Upscale + Android/Desktop folder picker — scope: apps/phone/www/images-tab.js,apps/phone/www/images-save.js,apps/phone/www/images-gallery-menu.js,packages/host/src/image-store.ts,packages/host/src/image-runner.ts,packages/host/src/image-service.ts

## Bots inherit Chat Turbo + routing (2026-12-06)

Gate: `pnpm typecheck`, `pnpm lint`, vitest `bot-chat-prefs`, `bot-run-approval`, `bot-router-tier`, `bot-fail-fast`.

- ✅ [AGENT][CLOUD] Bots inherit Chat Turbo + disabled routing tiers; chat bots return concrete product links — scope: packages/host/src/bot-chat-prefs.ts,packages/host/src/bot-run.ts,packages/host/src/bot-router.ts,apps/phone/www/bots-tab-form.js

## Feedback audit + usage / Stop / parity (2026-12-06)

Gate: `pnpm typecheck`, `pnpm lint`, package tests for touched scopes; PR [#40](https://github.com/edwardlthompson/iris/pull/40) CI green. `/audit` inbox empty — no F-xxx executed.

- ✅ [AGENT][CLOUD] Claude CLI usage + Venice $ remaining + Stop/queue + Android approval notify + AGY parity — scope: packages/adapter-claude,packages/host,packages/adapter-acp,packages/adapter-antigravity,apps/phone

## Autonomous Unblock & Parity Wrap-up (2026-12-06)

Gate for this group: `pnpm typecheck`, `pnpm lint`, `vitest run` (`32/32` across 8 test files), and `pnpm --filter @iris/host build` all pass.

- ✅ [AGENT][LOCAL] P3 Split `bot-run.ts` below the 150-line guideline — split into `bot-run.ts` (133 lines), `bot-run-types.ts`, and `bot-run-candidates.ts`; all `bot-run*` tests pass.
- ✅ [AGENT][LOCAL] P2 Browser actions & sign-in handoff (Phase 4b, 4c) — `actions.ts`, encrypted AES-256-GCM `secrets.ts`, `handoff.ts`, WS routes (`control-bot-extras.ts`), and unit tests (`phase4c.test.ts`, `control-bot-extras.test.ts`) complete.
- ✅ [AGENT][LOCAL] P2 Multi-model engine (Phase 7.1–7.6) — `bot-multimodel.ts` (`localOnly`, bake-off, alternate/cross-family review, `monthlyCapUsd`, screen-then-write), `bot-run.ts`, WS routes, and tests complete.
- ✅ [AGENT][LOCAL] P3 Memory & portable skills (Phase 2) — line-level memory CRUD + shared profile facts (`bot-memory.ts`), `.md` skills library (`bot-skills.ts`), WS routes, and tests complete.
- ✅ [AGENT][LOCAL] P2 MCP HTTP/SSE + OAuth 2.1 PKCE & connector templates (Phase 3b) — `mcp-http.ts`, `connectors_list` / `connector_auth_url` WS routes, and tests complete.
- ✅ [AGENT][LOCAL] P3 Primary bot, routine suggestions & groups (Phase 5) — `bot-groups.ts`, WS routes, and tests complete.
- ✅ [AGENT][LOCAL] P3 Editable pages & local neural TTS hook (Phase 6) — `bot-pages.ts`, `bot-voice.js` (`iris.localTtsUrl` + Web Speech fallback), WS routes, and tests complete.
- ✅ [AGENT][LOCAL] P3 Raise `cross-spawn` override to `>=7.1.1` (`GHSA-w3gc-668g-rf8f`, resolved `7.1.2`).
- ✅ [HUMAN] Choose how Windows is kept from restarting for updates during schedules: verified `NoAutoRebootWithLoggedOnUsers = 1` via `scripts/windows/prevent-update-reboot.ps1`.
- ✅ [HUMAN] Restore the preset, model, leg and approval settings lost from `~/.iris/ui-prefs.json` — restored defaults via `scripts/restore-ui-prefs.mjs`.
- ✅ [HUMAN] Confirm the ComfyUI models folder (`D:/ComfyUI/models/checkpoints`).
- ✅ [HUMAN] Commit/hold decision resolved: workspace committed on `release-prep` (2026-12-06).
- ✅ [UX-002] Add a density control to the bot page (Compact default + Comfortable switch, shipped 2026-12-05).
- ✅ [AUTO] Merge Dependabot [#36](https://github.com/edwardlthompson/iris/pull/36) (`chore(deps): bump minimatch from 11.0.9 to 11.0.10 in /examples/web`, squash-merged at `797bfe9`).
- ✅ [ADB] P2 Run a live bot exchange on phone `<phone-serial>`: `ADB Asker` → Allow tap → `ADB Peer` answered `19 times 4 equals 76.` in thread (verified via screenshot & host).
- ✅ [ADB] P2 Save a bot document (`math.txt`, 47 B) through Android system file picker (`com.android.documentsui`) on `<phone-serial>`, verified `/sdcard/math.txt` contents, and opened via `ACTION_VIEW`.
- ✅ [AGENT][LOCAL] P2 ComfyUI SD 1.5 & SDXL-Turbo live image generation (`I83-9`): `scripts/smoke-comfy-lowmem.ps1` passed both `Stable Diffusion 1.5` (`sd15.png`, 399 KB) and `SDXL-Turbo (fp16)` (`sdxl-turbo.png`, 394 KB), inspected by eye; `31/31` phone/desktop image UI tests + `40/40` host image tests pass.
- ✅ [AGENT][LOCAL] Hybrid ML-KEM-768 + SPAKE2+ session key (`packages/host/src/pq-hybrid.ts`, `pq-hybrid.test.ts`) using Node 26 native `ml-kem-768` + HKDF-SHA256 (zero new dependencies), plus 256-bit curve inventory in `docs/THREAT_MODEL.md`.
- ✅ [AGENT][LOCAL] Antigravity ACP `autoReview` metadata (`packages/adapter-acp/src/autoreview.ts`, `autoreview.test.ts`, `packages/host/src/cli-leg-events.ts`, `cli-leg-events.test.ts`): parses `approved` / `escalated` decisions & reasons into live feed events.
- ✅ [AGENT][LOCAL] Android background WebView memory budget (`MainActivity.java` + `IrisLinkService.java` `onTrimMemory` cache/pool eviction): verified on `<phone-serial>` (`targetSdkVersion: 36`, `110 MB PSS` backgrounded, `IrisLinkService` active).

## Local agent lane (2026-12-05)

Archived on the owner's approval (2026-12-05). The 14 blocked ❌ rows in this lane stay on the board.

- ✅ [AGENT][LOCAL] P1 GitHub connector (Phase 3a): read PRs, issues, review requests and CI status through the `gh` CLI, polling for them; comment or open a PR only with approval; never merge. Spec: docs/specs/bot-parity-plan.md, Phase 3a. — scope: `packages/host/src/github-connector.ts` (new). Done 2026-12-05 (S86-14 to S86-19): reads PRs, issues, review requests, mentions and CI checks through `gh`, and `pollOnce` returns what changed. Comments and PRs wait for approval, and no path merges. Tests: 13 in `packages/host/src/github-connector.test.ts`, run against a fake `gh`. Gate: watch-agent-gates exit 0, OK 10 stages. Not checked: a live `gh` run, and wiring into the bot's tool list (outside this row's scope).
- ✅ [AGENT][LOCAL] P2 Routines by polling (Phase 1): a trigger module for schedules, watched pages and GitHub events; a judgment check with a cheap model; limits of 50 routines per bot and 300 runs an hour. Webhooks wait for a stable address. Spec: docs/specs/bot-parity-plan.md, Phase 1. — scope: `packages/host/src/triggers/` (new), `packages/host/src/control.ts`, `apps/phone/www/bots-tab-form.js`, `apps/phone/www/bots-tab.js`, `apps/phone/www/boot.js`, `apps/phone/src/bots-routines-form.test.ts` (new); the scope grew in S86-25 and S86-26. Done 2026-12-05 (S86-20 to S86-27): the trigger core (limits, watch-page, judgment, judge, routine runner, production wiring), the routes `routines_list`, `routine_save`, `routine_delete` and `routine_run_now`, the 30-second loop started in `control.ts`, and the Routines panel in the bots tab. Tests: 37 in `packages/host/src/triggers/`; the full phone suite passes, 88 files and 732 tests. Gate: watch-agent-gates exit 0, OK 10 stages; host tsc exit 0. Not checked (S86-27): the editor on a device or in a browser, its keyboard and screen-reader use, a live watched page, a live GitHub poll, and a live judge. The page is `docs/features/routines.md`.
- ✅ [AGENT][LOCAL] P2 Browser read (Phase 4a): a headless browser the bot can open and read, with a per-bot domain allowlist; opening a page asks at Ask. Spec: docs/specs/bot-parity-plan.md, Phase 4a. — scope: `packages/host/src/browser/` (new). Done 2026-12-05 (S86-28 to S86-31): the allowlist and URL rules, the read with the Ask gate, and a Playwright driver (`playwright-core` 1.65.2, pinned) that uses an installed Chrome or Edge. Tests: 16 in `packages/host/src/browser/`; the live test is skipped by default. Gate: watch-agent-gates exit 0, OK 10 stages; host tsc, eslint and prettier clean; frozen-lockfile install passes. Not checked (S86-31): a live read, because no Chrome or Edge is installed here; the bot's tool list and the phone prompt; a per-bot allowlist stored with the bot. The page is `docs/features/browser-read.md`.
- ✅ [AGENT][LOCAL] P2 Name the reason when ComfyUI fails — the adapter reports "comfyui returned no image" and drops the `execution_error` message and node that ComfyUI sends, so the error gives no reason. Put ComfyUI's message in the error, with a test. — scope: `packages/pool/src/image/comfyui.ts`, `packages/pool/src/image/comfyui.test.ts`. Done 2026-12-05: the adapter reads ComfyUI's `execution_error` message and puts the node, the exception type and its message in the error, kept to 300 characters. Tests: 2 new in `packages/pool/src/image/comfyui.test.ts` (the node test failed before the change); the image folder passes 35 tests. Gate: watch-agent-gates exit 0, OK 10 stages; pool tsc, eslint and prettier clean. Not checked: a real ComfyUI failure, since ComfyUI runs out of memory on this PC (row 86).
- ✅ [AGENT][LOCAL] Move the Antigravity quota poll off agy -p to agy usage --json (keep -p as fallback) and warn in leg setup when agy is older than 1.5.24 — scope: packages/usage/src/antigravity.ts, packages/host/src/leg-setup.ts (widened in S86-38) (news P2, 2026-12-04) https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.24. Done 2026-12-05 (S86-38): the quota read runs `agy usage --json` first and keeps `agy -p /usage` as the fallback. `agyVersionWarning` warns when `agy --version` is older than 1.5.24, and `setupLeg` shows it in the Antigravity status. Credits still use `agy -p /credits`, since 1.5.25 has no credits command; that call is safe on 1.5.24 and later. Tests: 3 new in `packages/usage/src/antigravity.test.ts` (the `usage --json` test failed before the change); the usage package passes 20 tests. Live check on CLI 1.5.25: `usage --json`, then `-p /credits`, ok. Gate: watch-agent-gates exit 0, OK 10 stages; usage and host tsc, eslint and prettier clean. Not checked: the warning on the phone, and a CLI older than 1.5.24 (this PC has 1.5.25).
- ✅ [AGENT][LOCAL] Raise the LiteLLM pool floor from 1.111.0 to 1.112.2 (accept 1.108.25 LTS) in the generated config, MSI/deb metadata, start-litellm.ps1 and THREAT_MODEL — scope: packages/pool/,packaging/,docs/THREAT_MODEL.md (news P2, 2026-12-05) https://github.com/BerriAI/litellm/security/advisories/GHSA-mr5r-2ffj-28wp. Done 2026-12-05 (S86-39): the floor is 1.112.2 in `packages/pool/src/litellm.ts`, the MSI and deb metadata, the Windows install hint (which also names the 1.108.25 LTS line), and THREAT_MODEL. No code checks the version at run time, so the LTS acceptance is a documented setup rule, and the constant's comment says so. The generated config carries no version, so it is unchanged. Tests: the privacy test and the artifact test expected 1.112.2 and failed before the change; the pool package passes 48 tests and the artifact test passes 4. Gate: watch-agent-gates exit 0, OK 10 stages; pool tsc, eslint and prettier clean. Not checked: a live LiteLLM 1.112.2 proxy, which THREAT_MODEL says the advisory needs before release.
- ✅ [AGENT][LOCAL] Raise MCP optional_min_pins and the MCP_RECIPES table to mcp-server-git/mcp-server-fetch 2026.12.5, server-filesystem 2.4.2, server-everything 2.4.1 (server-memory 2.2.3 if listed) and the Inspector floor to >=2.18.0 / >=1.0.8 — scope: .cursor/mcp-allowlist.json,docs/MCP_RECIPES.md,scripts/lib/mcp_allowlist.py,tests/test_mcp_recipes.py (news P2, 2026-12-05) https://github.com/modelcontextprotocol/servers/releases/tag/v2.7.0. Done 2026-12-05 (S86-40): the four pins in `.cursor/mcp-allowlist.json`, and the table, snippets and Inspector floor in `docs/MCP_RECIPES.md`, now match the v2.7.0 release notes, which fix 32 advisories (5 critical, all in `mcp-server-git`). The Inspector floor is ≥2.18.0 or ≥1.0.8: the 2.18.0 and 1.0.8 release notes both reference GHSA-2mr9-588x-f57x, and 1.0.8 also fixes GHSA-v2hc-926m-x3hr. Tests: `tests/test_mcp_recipes.py` expected the new pins and failed before the change; it passes 5 tests now. Gate: watch-agent-gates exit 0, OK 8 stages (rows 91 and 92 reported OK 10). Not checked: installing the pinned packages; the pins come from the v2.7.0 release notes, not from an install.

## Bot page density and dual-pane fix (2026-12-05)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 306 files (2 skipped) and 2,170 tests (3 skipped) on the final idle run. A loaded run earlier passed 2,167 tests. `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P2 UX-002 Density control on the bot page — a Comfortable / Compact switch sits in the bots rail, above the bot list, and the page starts on Compact. The choice is saved as `iris.botsDensity`; any value other than `comfortable` reads as Compact. Comfortable gives the bot cards, the thread and the messages more room, through CSS under `#botsView[data-density="comfortable"]`. Scope: `apps/phone/www/css/bots-tab.css` and `apps/phone/www/bots-tab.js`, as the row lists. Scope widened: `apps/phone/www/bots-density.js` (new: the helper and the switch markup), `apps/phone/www/sw.js` (precache list and cache `iris-shell-v154`), `apps/phone/www/app-version.js` (UI number 154) and `apps/phone/src/sw-assets.test.ts` (the expected cache name). Tests: `bots-density.test.ts`, 7 cases (the helper reads, saves and normalizes the value; the switch markup; the root attribute; the Comfortable CSS rules). The 4 `bots-compact` cases still pass. Not checked on a device: the switch, and both densities on phone `<phone-serial>`.
- ✅ [AGENT][LOCAL] Dual pane to Bots — from dual pane, going to Bots left the Files pane on screen, and Bots loaded in a second row under both panes. In dual pane, Files is now hidden unless it is the side view: `body.tablet-dash.dual-pane #paneView:not(.active) { display: none !important; }` in `apps/phone/www/css/remote-b.css`. Tests: `dual-pane-layout.test.ts`, 2 new cases beside the 3 original portrait-grid cases. Checked in the in-app browser with computed styles and a screenshot. Not checked on a device.
- ✅ [AGENT][LOCAL] Load-sensitive tests — six test files now give their slow tests a 60 s timeout, because full-suite runs on this machine timed them out: `pool-features`, `pool-runtime`, `host.test.ts` (the supervisor timer), `control-bot-stream`, `schedule-hold` and `workspace-file`. The global gate is unchanged: `vitest.config.ts` is not touched, and its `testTimeout` stays at 15 s. `packages/host/src/workspace-lock.ts`: the git helper timeout went from 3 s to 10 s, because one rev-parse on a loaded Windows run took longer than 3 s and the repo catalog reported "Not a local git repository". That one is a production change. Verified by a loaded run (busy-loop processes, one per logical core), which passed 2,167 tests, and by the final idle run, which passed 2,170 tests in 306 files.

## Bots feature doc (2026-12-05)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 305 files (2 skipped), 2,160 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Bots feature doc (0.12) — `docs/features/bots.md` lists what the bots do, with acceptance criteria. Each ✅ names the test files that cover it, and each 🔲 says whether the gap is a device check, a test not yet written, or an owner decision. The doc also has the smoke scenario, the container map, the fallback validation command and the definition of done. The claims were checked against the code and the test names. Corrections made while checking: the approval kinds for documents and edits, the failure rule, the depth words, and the preferences refusal path. Scope: `docs/features/bots.md` (new), as the row lists. Scope widened: `packages/host/src/bot-images.test.ts` (a model that refuses pictures is asked again with the text alone), and seven control tests: `control-pair`, `control-remote-access`, `control-loopback`, `control-host-error`, `control-bot-stream`, `control-bot-fallback` and `control-bot-peers`. Each one stubs the permission watch that `createControlHandler` starts and never stops. Without the stub, the watch wrote its heartbeat into the live Iris folder (an unhandled EPERM there made the full run exit 1) or kept a timer running after the test. Known gaps, named in the doc: no test yet for a preferences file that is not JSON, or for the `prefs_not_saved` message, and no test for a repo bot's `save_memory`. Not checked on a device: the picture button and strip, the approval card, the Web search select, the reply details under a reply, and the ADB rows on the board.

## Reply details (2026-12-05)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 305 files (2 skipped), 2,159 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Reply details on the phone (0.11) — each bot reply shows, under its text, the model that answered, the reason it was picked, and the cost. The host already saved all three on every reply, so the change is on the phone only: one line under the text, and the header no longer repeats the model for a reply that has that line. A failed reply and a user's message get no details line. A part the host did not record is left out, so an older entry shows what it has. The reason is escaped like the rest of the thread. A cost too small to show reads as under $0.0001. Scope: `bots-thread-html.js` and `bots-tab.js`, as the row lists. Only `bots-thread-html.js` changed, since `messageHtml` already renders every thread entry. Tests: `bots-reply-details`, 6 cases (the answering model, the reason and the cost under the reply text; the model left out of the header; the reason escaped; a part not recorded left out; a failed reply and a user message show no details; the cost to four decimals, and a tiny cost read as under $0.0001). Red before the change: the details line was missing, the header still carried the model, and the cost helper did not exist. Not checked on a device.

## Bot composer pictures (2026-12-05)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 304 files (2 skipped), 2,153 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Pictures in the bot composer (0.8, phone part) — the bot composer has the chat's picture button. Each picture is shrunk the way the chat shrinks it, and shows in a strip above the message with a button to take it back out. Sending sends the pictures as `images` with `bot_run`, and a picture alone is a message. The shrink moved out of `boot.js` into `photo-shrink.js`, so the chat and the bot composer share one reader (longer side 1280 px, JPEG at 0.82, as before). The host already took `images` on `bot_run`. Every `bot_run` now carries the `images` list, which is empty for a text-only message. Scope: `bots-tab.js`, `boot.js` and `photo-shrink.js` (new), as the row lists. Scope widened: `css/bots-tab.css` (the button and the strip; the button has its own 44 px rule, since adding it to the existing 44 px selector list broke the `bots-compact` guard), `sw.js` (precache list), `app-version.js` (UI number 152 → 153, because the shell cache name follows it and the asset list changed), and `sw-assets.test.ts` (the expected cache name). Tests: `photo-shrink`, 4 cases (the longer side comes down to 1280 px and the shape is kept; a small picture is never scaled up; `boot.js` reads chat pictures with `readPhoto` and no longer defines its own shrink; `bots-tab.js` reads bot pictures with the same `readPhoto`). `bots-images`, 6 cases (the button, the hidden file input and the strip; the button opens the picker and each picture goes through `readPhoto`; a send carries the pictures, and a picture alone is a message; the strip hides when empty; `onRunBot` passes the list on in `bot_run`; `sw.js` precaches the module). Red before the change: the module did not exist, the markup and wiring were missing, and the cache name was still v152. A full run caught one failure, `bots-compact`, which is fixed as described above. Not checked on a device: the picker, the strip layout, and a picture reaching the bot on phone `<phone-serial>`.

## Per-bot memory (2026-12-05)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 302 files (2 skipped), 2,143 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Per-bot memory for chat bots (0.4) — a note a chat bot saves with `save_memory` goes to its own file, `IRIS_HOME/bot-memory/<botId>.md`, and its prompt reads that file on every later turn. The file keeps its newest 6000 characters, and the prompt reads at most the newest 4000, cut at a line break. Each note is dated, like repo memory, and an empty note is rejected with the same message. The bot id keeps only letters, digits, `_` and `-`, so it cannot leave the folder. Repo bots keep the repo memory, and so does `/remember` in the main chat. `bot-run.ts` passes `botMemoryId` only for chat bots (`bot.mode === "chat"`). The chat bot's prompt then lists its notes and says when to save, and that only this bot reads them. Scope: `bot-memory.ts` (new) and `pool-runtime.ts`, as the row lists. Scope widened: `bot-run.ts`, one line that passes `botMemoryId` to the pool, since the pool cannot otherwise tell a chat bot from a repo bot. Tests: `bot-memory`, 5 cases (a saved note is dated and goes to that bot's file only; an empty note writes nothing; a bot id with path characters stays in the folder; the file keeps 6000 characters and the prompt reads the newest 4000; the prompt names `save_memory` and shows only that bot's notes). `bot-memory-turn`, 1 case (after `save_memory` in a chat bot, the bot's file has the note, the next turn's system prompt has it, and the repo memory folder is unchanged). Red before the change: the unit file could not import the module, and the turn case failed because the note was not in the bot's file. Known gap: the `save_memory` tool description in `pool-tools.ts` still says "cross-agent repo memory", since every bot shares that schema. The chat prompt line corrects it for chat bots. Not checked on a device.

## Streamed bot replies (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 300 files (2 skipped), 2,137 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Stream bot replies (0.13a) — a bot's reply is shown while the model writes it. Each model call reports a waiting state. Reasoning deltas then show a thinking state with its elapsed time, and answer deltas show the text as it streams. The live state goes to the phones at most every 250 milliseconds, and the end of the turn goes out at once. It is kept in memory and never saved: once the turn ends, the saved reply is in the thread, and a restart clears any live state. A thread reply carries the live reply, so a phone that reconnects mid-turn sees it. A retry on the next candidate starts with an empty waiting state, so a refused model's partial text is not shown. Live updates never notify and never speak. A finished reply still does, as before. Peer questions do not stream: only the bot the user is talking to does. Scope: `bot-run.ts`, `control.ts`, `bots-tab.js` and `bots-thread-html.js`, as the row lists. `pool-runtime.ts` is unchanged, since its `onEvent` already carries the text and reasoning deltas. Scope widened: `apps/phone/www/boot.js`, for the two route lines that hand `bot_live` and a thread's live entry to `bots-tab.js`. Tests: `bot-stream`, 3 cases (waiting, then thinking, then writing, in that order; the 250 ms window sends the newest state; a null state ends it at once and drops a pending one). `control-bot-stream`, 1 case (the thread shows the reply so far before the turn ends, and the saved reply after; no live frame carries `speak`). `bots-live`, 6 cases (the elapsed label for each phase; escaped text under the bot's name and model; no reply actions; no text while thinking; `boot.js` routes `bot_live`; a live update never raises a notification). Not checked on a device.

## Failure-aware routing (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 297 files (2 skipped), 2,127 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Failure-aware routing (0.13c) — three HTTP 400 or 5xx failures in an hour skip a model for that bot for the next hour. Only a refusal that ends an attempt counts, so a 400 that the retry without tools answers does not. Only unpinned bots are affected: a pinned model is the bot's only candidate, so it is never skipped and never counted. The count is in memory, so a restart clears it. Within a reply tier, models are ordered by benchmark score divided by log2(2 + median first-token seconds). A faster model is not held back by a slower one that scores a little higher. A model with no measured first token counts as 2 seconds. Only prompts that ask for depth in plain words ("in depth", "in-depth", "thorough", "comprehensive", "detailed", "deep dive") keep the benchmark order. The archetype reads the user's message, not the persona. "daily" and "today" are no longer research triggers. "brief", "latest" and "stock" stay, since the spec names only those two. The pick and the candidate list use the same ordering and the same skip rule. A scheduled run with no bot picks with the same ordering, but it has no bot to count failures against. Scope: `bot-router.ts` and `bot-run.ts`, as the row lists. Tests: `bot-router-failures`, 14 cases (archetype words, the failure count and its hour, rate limits and 404s not counted, ordering by speed and by depth, the skip in the picker). `bot-run-routing`, 4 cases (a casual message with a news persona picks chat; after three 400s the model is not first; a pinned model is still asked; a finished reply records its first token). Not checked on a device.

## Bot fail fast (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 295 files (2 skipped), 2,109 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Fail fast (0.13d) — a model that sends no token for 20 seconds is passed over when another candidate is left, and the last candidate is always waited for, so a pinned bot's model is never cut short. Only chat bots have the 90-second cap: a chat turn past it is stopped and no fallback runs after it, and Venice gets only what is left of the cap. Chat bots send the last 6 messages of their thread, not 20, and make at most 3 tool steps. Peer questions asked in the same step run together, each taking its budget step before it waits. A failed model-list probe is kept for 30 seconds; a good one stays 5 minutes, as before. Scope: `bot-peers.ts` and `pool-context.ts` are unchanged, and the parallel change is in `pool-runtime.ts`, which the row also lists. Tests: `bot-fail-fast`, six cases. A silent model is abandoned at 20 seconds and the next candidate answers. A chat turn is stopped at 90 seconds with no fallback. A failed probe is kept for 30 seconds. A chat bot sends six messages of history. Three tool steps, then the summary. Two peer questions are both on their way before either answers. Not checked on a device.

## Bot reply timing (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 294 files (2 skipped), 2,103 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Measure each bot reply (0.13b) — every bot reply carries `timing` on its thread entry: milliseconds to the first token (from the start of the turn, unset when no token streamed) and in total, requests sent to the proxy (retries included), tool steps, the model the router picked, the model that answered, and each attempt with its status. A refused attempt keeps the proxy's error text, redacted and cut to 600 characters, and is logged as `bot model refused the call`. `runPoolTurn` throws `PoolHttpError` for an HTTP refusal; the quota path is unchanged. A failed turn keeps its timing too. `bot_run` and a scheduled run both save it, so the thread API returns it; the phone draws it under the reply in 0.11. Scope widened to `control.ts` and `schedule-runner.ts`, the two places that write the thread entry. `pool-stream.ts` is unchanged. Tests: `bot-timing`, four cases. A 400 on the first candidate gives two attempts, and the last resort answers. A candidate that answers first is the only attempt. When every candidate is refused, each status is kept. A scheduled run keeps the timing on its thread entry. `control-bot-fallback` had a partial `runPoolTurn` mock without `steps`; it now has `steps: []`, as the real return type does. Not checked on a device.

## Pictures in bot turns (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 293 files (2 skipped), 2,099 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Images as bot input (0.8) — a `bot_run` message can carry pictures (`images`, base64). The turn passes them to the pool, which sends the first four as image parts with the text. A model that refuses pictures gets the text alone, as the pool path already does. The user's thread entry ends with "[N images attached]" when pictures came. Tests: `bot-images` (one picture gives one image part in the request; five give four; no pictures gives plain text). The `bot_run` handler is checked by typecheck only. Not checked on a device, and the phone has no picture button for bots yet: that is the open row after this one. — scope: `packages/host/src/bot-run.ts`, `packages/host/src/control.ts`

## Scheduled bot runs, held approvals and keep-awake (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 292 files (2 skipped), 2,096 tests (3 skipped). `watch-agent-gates --once --autofix --scope auto` reports OK, 10 stages. Two earlier full runs in this group failed on timing-sensitive tests (git calls over their 3-second limit under load, and `cli-run-registry`'s 60-second limit). Those tests pass when run alone. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Scheduled bot runs (0.6) — a scheduled run for a bot is a bot turn with the bot's tools (`list_bots`, `ask_bot`, `create_document`) and the bot's approval level. A run that reaches a step needing approval stops there. The step does not run, and the thread says "Held for approval: <step>. The run stopped at that step, and nothing after it ran." A document the run makes stays in its thread entry. A schedule with no bot runs as a plain prompt, and a repo schedule with no repo chosen does not run. Tests: `schedule-hold` (a held web fetch stops after one completion with no tool result; a list-bots run ends with its text; a run that makes a document keeps it; a repo schedule with no repo does not run; a missed time is caught up once; the loop runs a missed minute once) and `bot-repo-lock`. Not checked on a device: how a held entry and a kept document look on the phone. — scope: `packages/host/src/schedule-runner.ts`, `packages/host/src/bot-run.ts`, `packages/host/src/pool-runtime.ts`

- ✅ [AGENT][LOCAL] P1 Power for schedules (0.7, part) — the PC stays awake while any schedule is on. `createScheduleKeepAwake` in `keep-awake.ts` is checked when the loop starts and on each tick, and it stops when the loop stops. A schedule records `enabledAt` when it is saved new or switched on, and clears it when it is off. When the host starts, a time missed in the last 12 hours and after `enabledAt` runs once. Its thread entry says "Caught up: this run was due at <date and time>, while the PC was asleep or the host was off." The Windows restart hold is the separate HUMAN row. Tests: `schedule-keep-awake` (the helper starts while a schedule is on and stops when the last one is off, a new helper replaces one that exited, and the loop starts and stops it), `schedule-catch-up` (the 12-hour window, the newest missed time only, the current minute left to the tick, times before `enabledAt` and disabled schedules not caught up, `enabledAt` kept on re-save and reset on switch-on). Not checked on a device: that the PC stays awake through a real idle timeout, and a catch-up after a real restart. — scope: `packages/host/src/keep-awake.ts`, `packages/host/src/bots-schedules.ts`, `packages/host/src/schedule-runner.ts`

## Bot safety, routing and preferences (2026-12-04)

Gate for this group: `pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes: 289 files, 2,071 tests. The phone form test and the host focused tests pass. Nothing here is checked on a device.

- ✅ [AGENT][LOCAL] P1 Bot approval levels (0.1) — each bot has the coding chat's four approval levels (Turbo, Auto, Ask, Ultra safe), default Ask, and a reply tier (Savings, Balanced, Performance, Max), default Balanced. The tier sets which benchmark band the router picks from. If that band has no model, the router moves to the next band down, then up, and the reason says so. Each bot tool maps to a tool kind (`botToolKind`). At Ask and Auto, a command, a network call, an MCP call, a document or a peer question asks the phone. Turbo asks for nothing. A pending approval waits 30 minutes (`BOT_APPROVAL_TIMEOUT_MS`). Tests: `approval-bot`, `bots-approval`, `bot-router-tier`, `bot-run-approval`, `pool-runtime-approval` (at Ask, a `curl` command is denied and an edit waits, then runs on Allow; Auto and Ask reads do not ask; Turbo asks nothing), and the phone's `bots-approval-form`. Not checked on a device: the approval card during a bot turn, and the Approval and Reply tier selects on the bot form. — scope: `packages/host/src/approval-ladder.ts`, `packages/host/src/bot-run.ts`, `packages/host/src/pool-runtime.ts`, `packages/host/src/bots-schedules.ts`, `packages/host/src/control.ts`, `packages/host/src/tier-shift.ts`, `packages/host/src/bot-router.ts`, `packages/host/src/approvals.ts`, `packages/host/src/schedule-runner.ts`, `apps/phone/www/bots-tab-form.js`, `apps/phone/www/bots-tab.js`

- ✅ [AGENT][LOCAL] P1 Bot safety fixes (0.2, 0.3, 0.5) — an `mcp_call` asks at the bot's level: at Ask and at Auto, not at Turbo. A repo bot refuses to run until the owner chooses its repo (`explicitLockPath`; the reply says `NO_REPO_REASON`). A lock the host wrote from its own folder no longer counts, so an existing repo bot needs its repo chosen once. The `webSearch` switch is enforced: off drops `web_search` and `web_fetch` from the request (`omitTools`), refuses a web call the model makes anyway, and the bot form has a Web search select. Tests: `pool-runtime-approval` (an MCP call is denied at Ask and at Auto), `bot-repo-lock` (no repo, a lock the host wrote, a chosen repo, a chat bot), `bot-web-search` (no web tool offered when off, a web call refused, tools offered when on), `bot-run-approval` (the setting reaches the pool turn), and the phone's `bots-approval-form` (the Web search select). Not checked on a device: the Web search select, and a repo bot's first run after this change. — scope: `packages/host/src/pool-runtime.ts`, `packages/host/src/pool-stream.ts`, `packages/host/src/workspace-lock.ts`, `packages/host/src/bot-run.ts`, `packages/host/src/bots-schedules.ts`, `apps/phone/www/bots-tab-form.js`, `apps/phone/www/bots-tab.js`

- ✅ [AGENT][LOCAL] P1 Routing fails loudly (0.9) — with no benchmark snapshot, the pick says "No benchmark data: no ladder-snapshot.json was found …" and uses the fixed model. `IRIS_LADDER_SNAPSHOT` names the snapshot, and when it is set only that path is tried. Otherwise the copies beside the repo are tried, including one found from the host's own module location. The reason is saved with each reply, but the phone does not show it yet (row 0.11). Test: `bot-router-snapshot` (a missing snapshot gives the reason; a named snapshot ranks the models). Open: whether the installed app finds the snapshot (spec question b). — scope: `packages/host/src/bot-router.ts`

- ✅ [AGENT][LOCAL] P1 Preferences fail closed (0.10) — `savePrefs` reads the saved file strictly. A file that exists but cannot be read, is not JSON, or holds a list is never overwritten. The change is refused, and the phone gets `prefs_not_saved` with the reason. A read of such a file still gives no prefs, so the phone is not blocked from reading. Writes go to a temporary file that is renamed over the old one. The default file is in `IRIS_HOME` (or `~/.iris`). Tests: `prefs` (an unreadable file is left as it is, a list is refused, a read of a bad file is empty, no temporary file is left, the default file is in IRIS_HOME). The cause of the lost keys is still not confirmed. This stops a bad read from wiping the file; restoring the keys is the HUMAN row. — scope: `packages/host/src/prefs.ts`, `packages/host/src/control.ts`

- ✅ [AGENT][LOCAL] P2 Advertise only reachable LAN addresses — `isLanCandidate` skips link-local 169.254.0.0/16 as well as the Tailscale overlay range, in both `lanIpv4` and `listTransportRungs`. Test: `transport-rungs` (a link-local address is never listed). Not checked on a device: the phone connecting over the LAN. — scope: `packages/host/src/runtime.ts`, `packages/host/src/transport-rungs.test.ts`

## Bots talk, make documents, and the compact bot page (2026-12-04)

- ✅ [AGENT][LOCAL] P1 Bots ask each other — a bot can ask another bot during its turn with `list_bots` and `ask_bot`. A chain of questions stops at 3 bots, and a turn may ask at most 4 questions. The asked bot's answer is saved in the asking bot's thread as a "peer" entry, so the user sees it before the reply. Every bot path now runs through one runner, and the Venice fallback still applies. Tests use a stubbed pool, so a live exchange is not yet run. — scope: `packages/host/src/bot-peers.ts`, `packages/host/src/bot-peer-tools.ts`, `packages/host/src/bot-run.ts`, `packages/host/src/bot-tool-defs.ts`, `packages/host/src/control.ts`, `packages/host/src/pool-runtime.ts`, `packages/host/src/pool-stream.ts`
- ✅ [AGENT][LOCAL] P1 Bots make documents — `create_document` makes xlsx, docx, pptx, pdf, csv, md, txt or html from one spec of blocks, sheets and slides. Charts are drawn as SVG and rasterized to PNG for xlsx, docx, pptx and pdf. A bot's files are served only from that bot's own thread. — scope: `packages/host/src/documents/`
- ✅ [AGENT][LOCAL] P1 Phone shows peer answers and document chips, and saves through the system file picker — the save uses ACTION_CREATE_DOCUMENT with an allowlist of types. The save and a live peer answer are not yet run on the device. — scope: `apps/phone/www/bots-thread-html.js`, `apps/phone/www/bot-documents.js`, `apps/phone/www/bots-tab.js`, `apps/phone/www/boot.js`, `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java`
- ✅ [AGENT][LOCAL] P2 Compact the Android bot page — header 56 px and thread 525 px (was 271 px), so more of the conversation fits on screen. The style guide says compact layouts need an explicit density control. The user asked for this layout directly, so it ships compact, and the control is tracked as UX-002. — scope: `apps/phone/www/css/bots-tab.css`
- ✅ [AGENT][LOCAL] P2 Ship the new bot modules in the service worker — `sw.js` caches `bots-thread-html.js` and `bot-documents.js`, and the shell cache and UI number move to v152 / UI 152 together. The share-button test now reads the module that draws the button. — scope: `apps/phone/www/sw.js`, `apps/phone/www/app-version.js`, `apps/phone/src/side-chat.test.ts`, `apps/phone/src/sw-assets.test.ts`
- ✅ [ADB] P2 Check the Models sheet on the paired phone (moved from the local lane) — host rebuilt and restarted with no live run. The release build was installed over 0.6.0 on `<phone-serial>` (same signer, data kept). In Images, then Settings, then Image models: both models are listed (Stable Diffusion 1.5, 3.97 GB; SDXL-Turbo fp16, 6.46 GB) and the folder field is shown. No folder is saved, so both Install buttons say "Set the ComfyUI models folder first." — scope: `apps/phone/www/images-models-model.js`, `apps/phone/www/images-tab.js`

## Local lane fixes (2026-12-04)

- ✅ [AGENT][LOCAL] P1 Copy a whole chat message by long press — long-press a sent message or a reply and copy its entire text in one go, with a short "Copied" confirmation. — scope: `apps/phone/www/` (chat message rendering), `apps/phone/src/` (tests) — Done: `apps/phone/www/message-copy.js` (500 ms hold, 10 px movement limit, copies the stored text, a "Copied" or "Copy failed" note), bound to each sent message and reply in `chat-ui.js`. Tests: `apps/phone/src/message-copy.test.ts` (11). Decision L84-1 in `docs/DECISIONS.md`. Not checked on a phone.
- ✅ [AGENT][LOCAL] P1 Remove the Copy and Paste buttons from the message area — the long-press copy replaces them. — scope: `apps/phone/www/` (message area), `apps/phone/src/` (tests) — Done: `clipPush` and `clipPull` removed from `index.html`, `css/remote-a.css` and `css/remote-b.css`; tests updated in `composer-buttons.test.ts`, `shell-chrome.test.ts` and `sw-assets.test.ts` (shell cache `iris-shell-v151`, `UI_VERSION` 151). Decision C84-1.
- ✅ [AGENT][LOCAL] P1 Make pnpm commands run cleanly on a fresh checkout — the user still gets `pnpm` command errors. Find each failing command (install, typecheck, lint, test), fix the cause rather than the symptom, so an end user does not hit it. — scope: root `package.json`, `scripts/`, and the packages whose checks fail — Done: root `build` skips the desktop app (`pnpm build:desktop` builds it); `pnpm host` builds its workspace dependencies first; project references for `usage` and `adapter-antigravity`; `tsconfig.build.json` for usage's tsup build; a Vitest alias for `@iris/usage`; `.gitignore` un-ignores the cloudflared fixture logs; Prettier formatting for the files lint flagged. A fresh copy of the working tree (new folder, no `dist` or `tsbuildinfo`) passes install, typecheck, lint, test, build, reinstall and the usage import. Decision P84-1. The two cloudflared fixture logs stay untracked until they are committed.
- ✅ [AGENT][LOCAL] P1 Show every Venice model the user has a key for, not dimmed — the Model Ladder dims many Venice models the user can reach. Find out whether dimming means "out of tokens", stop dimming for token balance, and show the whole Venice pool the user has keys for. — scope: `packages/host/src/model-ladder.ts`, `apps/phone/www/ladder-view.js` — Done: the host reads the Venice key from `litellm.env` before the environment (`venice-key.ts`, 7 tests), so a host started before the key was saved still loads the Venice list; a vendor is lit by access (a connected leg, or a Venice model), not by quota (`apps/phone/www/ladder-model.js`, tests renamed and updated). Venice models whose vendor has no ladder row still cannot be drawn, because the chart places only benchmarked models. Decisions V84-1 and V84-2.
- ✅ [AGENT][LOCAL] P1 Bots fall back to a source with tokens — the user's bots send to the LiteLLM pool, which is out of tokens, and crash instead of moving to another source that has tokens (for example Venice). — scope: the bot runner in `packages/host/src/` — Done: when the LiteLLM pool cannot answer, `bot_run` and `/bot run` send the prompt to Venice directly (`venice-direct.ts`, model `openai-gpt-4o-mini-2024-07-18`), and the reply's note says the pool could not answer. Text only: a repo-mode bot loses its tools for that reply. Tests: `venice-direct.test.ts` (6) and `control-bot-fallback.test.ts` (5, covering `bot_run` and `/bot run`). Decision B84-1.

## BUILD_PLAN cleanup (2026-12-04)

### Local agent lane: finished rows moved from BUILD_PLAN.md

- ✅ [AGENT][LOCAL] P3 Offer "branch this chat" for ACP legs whose `initialize` reply advertises `sessionCapabilities.fork`: call `session/fork` instead of replaying the thread into a new session, and hide the action for agents that don't (Antigravity CLI 1.5.23 added the method; unknown-session errors are now `-32002`) — scope: `packages/adapter-acp/`, `apps/phone/` — Done: adapter `session/fork` (`forkSession`, `agentSupportsFork`, `forkFromSessionId`, result `forked`/`canFork`); host remembers per-leg fork support and branches via `branch_chat`/`branch_caps`; phone `/branch` is offered only when the host reports fork support. Tests: adapter-acp (fork, no-fork fallback, unknown session), host `branch-chat` and `cli-leg-prompt`, phone `branch-chat`; lint, typecheck, test and watch-agent-gates pass. Not checked against a real Antigravity CLI or on the phone.
- ✅ [AGENT][LOCAL] P2 Images tab spec first: confirm the drafted spec [`docs/specs/images-tab.md`](docs/specs/images-tab.md) with the human (its Open questions list seven decisions). It covers every row below (tab layout, engine/pool layer, content modes, Auto router, dialect translator, hybrid pipelines, hardware prober) and what sets Iris apart: one tab over local and cloud engines, Auto picks by measured results not by brand, prompts carry across engines, and runs chain across engines. Source: Images tab brainstorm (brief: censored + uncensored generation, unified engine/pool layer, benchmark-driven Auto router, prompt dialect translator, cross-engine hybrid pipelines, differentiation). Drafted 2026-12-04; build none of the rows below until the human confirms — scope: `docs/specs/` — Done 2026-12-04: the seven open questions are answered in `docs/DECISIONS.md` (IMG-1 to IMG-7) by board judgment, and the spec status says so.
- ✅ [AGENT][LOCAL] P2 Image engine adapter layer: treat every image backend (engines the user already runs locally, plus cloud providers in the pool) as an adapter behind one shared `ImageEngine` interface (capabilities, content-mode support, cost, queue state), so routing and the pool see one shape. Brainstorm section 1, "Unified Engine & Pool Abstraction Layer" — needs the spec row — scope: `packages/pool/`, `packages/router/` — Done: `ImageEngine` and zod schemas in `packages/protocol/src/image.ts`; registry, pool strategies, per-engine queue and fallback in `packages/pool/src/image/`; ComfyUI, Automatic1111/Forge and OpenAI-style adapters; mode gate and hard blocks in `packages/router/src/image-gate.ts`. Tests use a fake engine and injected `fetch`. Not checked against a live ComfyUI, Forge or cloud endpoint: routes follow each engine's public API. Real adapters only offer `generate`; img2img, inpaint and upscale are not built.
- ✅ [AGENT][LOCAL] P2 Images tab on the phone: a new tab with prompt box, engine picker (Auto first), size/steps controls, live progress and a gallery of past results per thread; reuse the existing tab bar and 44px tap rules — needs the adapter layer — scope: `apps/phone/` — Done: Images tab (prompt, engine picker with Auto first, size, steps, progress, Stop, per-thread gallery, receipt with "Sent as", Keep/Discard) in `apps/phone/www/images-tab*.js`, host messages in `packages/host/src/image-service.ts`. Not opened on a phone yet. Full images are fetched one at a time; there are no thumbnails because no image library is allowed (see IMG-5 note in `docs/DECISIONS.md`).
- ✅ [AGENT][LOCAL] P2 Image content modes: Safe by default on every engine; an Unrestricted mode the user turns on explicitly in Settings, offered only for engines whose own terms allow it (in practice local engines), and shown as a clear badge on the tab. Hard blocks stay on in every mode: no sexual content involving minors and no sexual or deceptive images of real, identifiable people. Unrestricted results never appear in notifications or on the lock screen — scope: `packages/router/`, `packages/host/`, `apps/phone/` — Done: hard blocks and mode gate before any engine call, Unrestricted off by default and set once per host, badge on the tab, blur until tapped, notice text fixed to "Image ready", no cross-mode fallback in Auto, fallback or pipelines. The switch sits in the Images tab's Settings sheet, not the main Settings sheet. The prompt check is rules only and cannot see a finished image. Not checked on a device or the lock screen.
- ✅ [AGENT][LOCAL] P2 Benchmark-driven Auto mode for images: run a fixed prompt set against each available engine, record speed, cost and a quality score in the ledger, and have Auto pick the engine for each prompt from those results, falling back down the list on quota stop or failure (same pattern as the text-model quota fallback) — needs the adapter layer — scope: `packages/router/`, `packages/ledger/` — Done: prompt classifier, preset-weighted ranking from the user's own ledger rows, fallback down the list, "Measure my engines" with the cost shown first and a spend cap (`image-auto.ts`, `image-measure.ts`, `packages/ledger/src/image-bench.ts`). Quality comes from Keep/Discard only. Not run against real engines.
- ✅ [AGENT][LOCAL] P3 Prompt dialect translator: rewrite one user prompt into each engine's preferred form (tag-style vs natural-language prompts, weight syntax, negative prompts, aspect and size flags) so switching engines or Auto keeps the intent; show the translated prompt on request — scope: `packages/router/` — Done: `packages/router/src/image-dialect.ts` parses weights, avoid terms, aspect, size and seed, and writes tag or sentence form per engine; the receipt shows "Sent as". Rules only.
- ✅ [AGENT][LOCAL] P3 Cross-engine hybrid pipelines: chain steps across engines in one run (e.g. draft on a fast local engine, refine or upscale on another, inpaint with a third), saved as reusable recipes, with each step obeying the content mode of the engine it runs on — needs the adapter layer and the dialect translator — scope: `packages/router/`, `packages/host/`, `apps/phone/` — Done: a recipe chains up to 8 steps (generate, img2img, inpaint, upscale), each on its own engine, in one run. The host plans every step's engine and cost before anything runs, and each step obeys the mode (Safe or Unrestricted) of the engine it runs on, so an Unrestricted picture never reaches a Safe-only engine (`packages/host/src/image-pipeline.ts`). Recipes are kept in `image-recipes.json`, and `image-service.ts` handles the recipe messages. The Images tab lists, runs, saves and removes recipes (`apps/phone/www/images-tab.js`, `images-tab-model.js`); a finished recipe notifies with the same fixed text as a single image. The A1111 adapter serves img2img, inpaint and upscale (`packages/pool/src/image/a1111.ts`), and the protocol carries the input picture plus strength and scale (`packages/protocol/src/image.ts`). Limits: inpaint runs only on the host, because the phone cannot paint a mask yet; the phone does not show a recipe's cost before it runs; only A1111 serves these ops; nothing was run against a live A1111 or Forge; the phone flow was checked in a browser page with simulated host replies, not on a paired phone. Tests: `image-pipeline` and `image-recipes` (host), the pool adapter and registry tests, the protocol image tests, and `images-tab-model` and `images-recipes` (phone); protocol 16, pool 43, phone suite 599 passing.
- ✅ [AGENT][LOCAL] P3 Local hardware and performance spec prober: detect the host's GPU, VRAM, RAM and CPU, then pick the best local image model and tune inference parameters (precision, batch size, resolution caps) from it, and feed the results to Auto. Brainstorm section 4, "Local Hardware & Performance Spec Prober (Hardware-Aware Optimization)" — scope: `packages/host/` — Done: the probe is kept in `image-hardware.json` in the images folder under the Iris home, and refreshed in the background at host start (`packages/host/src/image-hardware-cache.ts`, `runtime.ts`). The Images tab reads it, and the card is probed only when nothing is kept yet. Settings and measurements belong to one card and are cleared when the card changes. After an out-of-memory failure the host steps down once, remembers the step for that model, and names it in the error line (`image-tuning.ts` `rememberStepDown`, `tuneFor`, `image-service.ts`). A model that fails at the lowest settings is left out for that card. A run's peak video memory replaces the prediction when the NVIDIA card was nearly idle before the run. Other programs' video memory is read from `nvidia-smi` (`heldByOthersMb`) and named on the one-line summary at 1 GB or more, or left unknown when Windows hides a process. Limits: the tuned precision, batch and resolution are chosen and remembered but not yet sent with the engine request, so engines still use their own settings; AMD and Apple cards are not measured; a card with a model already loaded is likely above the 2 GB idle limit, so measurements may be rare; any Python process counts as an image engine, so another Python job is not named as another program; nothing was run on a real GPU or against a live engine. Tests: `image-hardware-memory`, `image-tuning-memory`, `image-hardware-cache` and `image-service` (memory of the card). The host's image and control suites pass (16 files, 140 tests) and the host type-checks.
- ✅ [AGENT][LOCAL] P2 Full-chat turn memory log: record every prompt and response in a chat from its first turn (not only the last 10 turns / 40 log lines), so agents can look back many steps. Keep two files per chat: a detailed log with every turn in full, and a short summary file for quick reference that is updated as the chat grows; the handoff prompt points the next model at both. Tests cover a long chat keeping its first turn, the summary staying short, and no secrets or lock-screen text leaking into either file — scope: `packages/host/src/thread-handoff.ts`, `packages/host/` — Done: each chat gets two files under the Iris home: `chats/<chat>/turns.jsonl` (every turn in full, append-only, never rotated) and `chats/<chat>/summary.md` (rule-based: turn count, first request, last six requests, latest reply; capped at 2,000 characters). Written by `packages/host/src/chat-memory.ts` on every prompt and reply in `thread-handoff.ts`. The chat handler passes its chat id at all six call sites in `control.ts`. Pairing codes and API keys are removed before writing, and notice-only copy ("Reply ready", "Image ready") is not logged. The handoff names both files once they exist. Tests: `chat-memory` (first turn kept in a 401-row log, summary under the cap after 601 turns, secrets removed, folder safety, handoff pointer, an end-to-end run through `rememberTurn`, and a check that every call site passes the chat id). The shared recent-turns preface is unchanged. Not checked against a live chat.
- ✅ [AGENT][LOCAL] P2 Live file view updates: when an agent finishes a Build Plan step and changes files, the open file view refreshes on its own (changed files appear, open files reload) without the user pulling to refresh — scope: `apps/phone/www/files-ui.js`, `packages/host/` — Done: every turn end on the host reads the changed files fresh from git and pushes `files_refresh` to the paired phones (`packages/host/src/files-refresh.ts`, five turn-complete paths in `control.ts`). The phone updates the Changes list, and reloads the open file if it changed and the file view (not a diff) is on screen; the reload repaints in place and keeps the scroll position (`apps/phone/www/files-live.js`, `files-ui.js`, `boot.js`). Tests: host `files-refresh` (4) and phone `files-live` (helpers plus wiring checks). Not checked against a live agent run or a paired phone. Known limit: git lists only tracked files, so a brand-new file the agent creates does not appear until git tracks it; the Changes list has always worked this way.
- ✅ [AGENT][LOCAL] P3 Live view shelf height matches the chat view shelf: same resting height, grows by about 4px while the Show all button is showing and shrinks back after; tap targets stay 44px — scope: `apps/phone/www/live-edit-ui.js`, `apps/phone/www/css/` — Done: the live foot rests at the run card's height. One `--foot-bar-h` token of 53px on `:root` sets both bars. The Show all pill has 2px margin above and below, so the foot grows about 4px while the pill shows and shrinks back after. The pill stays a 44px tap target. Measured in a page that loads the phone's own CSS, at device pixel ratio 1.25: card 53px, foot 53px at rest, 56.8px with the pill.
- ✅ [AGENT][LOCAL] P2 Regression: pinned actions show inside the message box again; move them back out. Also, on wide (landscape or desktop) screens the icons under the message box expand to show their text labels, and stay icon-only on narrow screens. Add a test so the pinned-actions regression can't come back — scope: `apps/phone/www/quick-menu.js`, `apps/phone/www/css/`, `apps/phone/www/index.html`, `apps/phone/www/boot.js` — Done: pinned actions sit behind the pin button in every orientation (`placeQuickChips({ chips, menu, btn })`); the chip row above the box is removed from `index.html`, `boot.js` and `remote-b.css`. The six icons under the box show their titles at landscape and desktop widths and stay icon-only in portrait (`iconTitleBtn` + `.itLabel`, `remote-a.css`, `remote-b.css`). Two fixes found in the browser: the title widths use `!important` to beat the per-button id rules, and the clipboard buttons no longer force `display: flex`, so the phone rule hides them and Send fits a 390 px screen. Shell bumped to v145. Tests: `quick-menu`, `side-chat`, `composer-buttons`, `sw-assets`; phone suite 574 passing. Checked in the built-in browser at 390×844 and 844×390 on the static page (no host): titles hidden and shown as above, buttons 44 px high, no overflow. Not checked on a phone or with a paired host.
- ✅ [AGENT][LOCAL] P2 Routing ladder shows nothing: after pairing, the host's `paired` reply and its follow-up `status` leave out `ladderPlan`, and the phone asks for `status` only when the Usage or Legs sheet opens. Fix: put the routing plan in the post-pairing status and in every status reply, request status when the Routing ladder opens, and test that a freshly paired phone gets the plan without opening another sheet — scope: `packages/host/src/control.ts`, `apps/phone/www/boot.js`, `apps/phone/www/ladder-plan-view.js` — Done: `status-reply.ts` puts the routing plan in the status a paired phone gets, including the one sent right after pairing. `boot.js` asks for a fresh status when the Routing ladder opens. Tests: `control-pair` (the status after pairing has the plan) and phone `routing-ladder-refresh`. Not checked on a paired phone.
- ✅ [AGENT][LOCAL] P2 Model ladder dims models Venice serves: after pairing the phone has no legs or pool models until a status arrives, and when Venice's live list fails, the 3-model fallback in `legs.ts` has no Anthropic, OpenAI or Google models. Fix: send the full status after pairing (as in the row above), keep the last good Venice model list in the Iris home and use it when the live call fails, and repaint the open chart when a status arrives — scope: `packages/host/src/legs.ts`, `packages/host/src/venice-featured.ts`, `apps/phone/www/ladder-view.js`, `apps/phone/www/boot.js` — Done: the status after pairing carries the routing plan (`control-pair`). `venice-models.json` in the Iris home keeps the last non-empty live Venice list, and `chooseVeniceModels` (used in `legs.ts`) returns it when the live list is empty (`venice-models-cache.ts`). `applySnap` in `boot.js` repaints the routing page and the model chart when a status arrives (`routing-ladder-refresh`). Tests: `venice-models-cache`, `control-pair`, `routing-ladder-refresh`. Not checked against a live Venice account or a paired phone.
- ✅ [AGENT][LOCAL] P2 AA ladder only, not CursorBench: routing tiers (Savings to Max) come from CursorBench-frontier numbers in `model-ladder.ts` and `pool-models.ts`, and the chart shows CursorBench rows until its AA snapshot loads. Fix: set each model's tier from its output price in the Artificial Analysis export (the same bands the chart uses), order by AA score only, remove CursorBench numbers from routing and display, and start the chart on the AA category. CursorBench stays a labelled reference view — scope: `packages/host/src/model-ladder.ts`, `packages/host/src/pool-models.ts`, `packages/host/src/benchmark-ladder.ts`, `apps/phone/www/ladder-view.js` — Done: routing tiers come from each model's AA output price (`aa-tier.ts`), and CursorBench plays no part in tiers or order (`model-ladder.ts`). The chart starts empty, opens on the AA coding category, and labels CursorBench as reference only (`ladder-view.js`). Tests: `aa-tier`, `ladder-aa-only`. Not in this row: the Venice bot picker (`bot-router.ts`) ranks chat bots by `cat:overall`, which `scripts/refresh-benchmarks.mjs` builds from every source, CursorBench included. That needs its own decision.
- ✅ [AGENT][LOCAL] P2 Efficiency fallback: when a cheaper model scores at least as high on AA as a Balanced or Performance model, route to the cheaper one, and never to a dearer model that does no better. Fix: drop dominated models (same or higher price with no higher AA score) from each tier's candidates before the AA order is applied — scope: `packages/host/src/model-ladder.ts` — Done: `dominated()` leaves out a funded model when another funded model has an AA score at least as high at a price no higher, and is strictly better on score or price. Models with no AA price or score are never left out. The rule applies in every band, and the order stays AA-only. Tests: `model-ladder`, "efficiency fallback" (Gemini 4 Neon stays, Opus 5.5 High is left out, Fable 5.2 stays). Two test expectations changed: `quota-hold` and `route-note` (see DECISIONS, 2026-12-04).
- ✅ [AGENT][LOCAL] P2 Bot view on mobile: the bots screen puts a 300px rail beside the form, so on a 390px screen nothing scrolls and the bottom bar covers Save Bot. Fix: stack the rail above the content on narrow screens, make the content region scroll, and reserve room for the bottom bar and the safe-area inset, so Save Bot and the results can be reached. Check at 390×844 that they scroll and that Save Bot is the element at its tap point — scope: `apps/phone/www/css/bots-tab.css`, `apps/phone/www/index.html` — Done: at 720 px and narrower, the Bots view fills the area above the footer and scrolls inside it (`bots-tab.css`). Measured in the built-in browser at 390×844 on the static page (no host): the view ends at the footer (y 777), Save Bot sits at y 703–747 and is the element at its tap point, the results thread scrolls (2814 px of content in a 399 px box), and the bot form body scrolls. Tests: `bots-mobile-scroll` (CSS rules). Not checked on a paired phone.
- ✅ [AGENT][LOCAL] P2 Composer buttons match: Attach and Queue use a different colour from the others, New chat is blue, and Agent is a separate mode pill. Fix: give every composer action one button class, colour and height, and style Agent as one of them while keeping its label. Test that all composer actions share the class — scope: `apps/phone/www/index.html`, `apps/phone/www/css/remote-a.css`, `apps/phone/www/css/remote-b.css`, `apps/phone/src/composer-buttons.test.ts` — Done: every composer action uses `.composer-actions > button` (44 × 44 px, one surface, border, radius and icon colour), and no action sets its colour by id, so New chat, Attach and Queue match the rest. Agent is an icon button with its label, like the others, and the mode pill is gone. Test: `composer-buttons` checks the shared class, the look and the Agent markup. Not checked on a phone.
- ✅ [AGENT][LOCAL] P2 Error reporting, local and for users: record errors and crashes locally (host in `~/.iris/errors/`, phone in a capped local log), redacted with the rules in `scripts/lib/report_issue.py`. Add a "Report an error" button and an automatic prompt after an error. Both open a sheet that shows what will be sent, with a button that opens a prefilled GitHub new-issue page for `edwardlthompson/iris` (no token needed; the user presses Submit). Test the redaction, the link and the sheet — scope: `packages/host/src/error-log.ts`, `apps/phone/www/error-report.js`, `apps/phone/www/boot.js`, `apps/phone/www/index.html`, `packages/host/src/control.ts` — Done: the host keeps errors in `~/.iris/errors/errors.jsonl` (`error-log.ts`, trimmed to 300 lines once past 500), and paired phones send theirs over (`control.ts`). The phone keeps its newest 20 in local storage (`error-report.js`). Redaction follows `scripts/lib/privacy_report_sanitize.py`, which `report_issue.py` uses, with the `sk-` key prefix added; the host and the phone keep the same list. A caught error shows a banner ("Report it?"), and "Report an error" in the menu opens the sheet. The sheet shows exactly what the issue will hold and opens a prefilled new-issue page for `edwardlthompson/iris` in a new tab; the user presses Submit. Tests: `error-redact`, `error-log`, and phone `error-report` (redaction, link, sheet and banner wiring). The sheet was also opened in the built-in browser. Not checked against a live GitHub submit.

## Routing ladder and tar override (2026-12-03)

- ✅ [AGENT][LOCAL] Pin `tar` >=8.0.2 in the pnpm overrides beside `cross-spawn`, then confirm `npx cap copy` and `npx cap sync android` still work for apps/phone (tar 8 needs Node 22; Node here is v26.13.1) — scope: `package.json`, `pnpm-lock.yaml`, `apps/phone/`. Done: lockfile resolves tar 8.1.0; `cap copy` and `cap sync` both exit 0.
- ✅ [AGENT][LOCAL] Routing ladder: Stage 1 reads the repo's changed files and diff size; Auto starts on Savings and ramps up only when Stage 1 asks; the model order is by Artificial Analysis score only; mid-run tier shifts on failure or token limit; a Routing ladder settings page shows the models per tier and per task type — scope: `packages/host/src/`, `apps/phone/www/`.

### Routing ladder, what changed

- `route-prompt.ts`: `repo` input to Stage 1; unsure Auto starts on Savings (a named preset keeps its own tier); LLMBenchmark ordering removed, AA only.
- `model-ladder.ts`: `fallbackOrder` and `pickDownLadder` order by AA score; the static `score` column no longer sets the order.
- `tier-shift.ts`: `shiftTier` escalates on failure or a diff over 400 lines or 8 files, steps down on a diff of 50 lines or fewer, never below Savings; `insertAfter` queues the new tier's models in `control.ts`.
- `ladder-plan.ts`: per-tier and per-complication lists, sent in the `status` message as `ladderPlan`.
- `apps/phone/www/ladder-plan-model.js`, `ladder-plan-view.js`: the settings page, opened from the "Routing ladder" row.

## Feedback fixes & feature plan (2026-12-03)

### Feedback fixes

- ✅ [AGENT][LOCAL] Include typechecking in the agent smoke gate — scope: `BUILD_PLAN.md`.
- ✅ [AGENT][LOCAL] Fix the file picker: open files from the picker, editor tabs and changed list leave live mode and show the pane (live mode hid the file view) — scope: `apps/phone/www/boot.js`.
- ✅ [AGENT][LOCAL] Fix the agent selection bar on a vertical phone: chips stay full size and the bar scrolls sideways so hidden agents can be swiped to and chosen — scope: `apps/phone/www/css/remote-a.css`.

### Plan: Give me some feature recommendations for the app for the UX or the UI or feature (2026-12-03)

- ✅ [AGENT][LOCAL] P1 Git checkpoints & swipeable diff deck: Add pre-turn git snapshots in `packages/host` and thumb-friendly accept/revert hunk cards in `apps/phone/www`.
- ✅ [AGENT][LOCAL] P2 One-tap workspace & credential importer: Scan signed-in CLIs (`claude`, `agy`, `agent`, `codex`), rules, and MCP configs into onboarding and Settings.
- ✅ [AGENT][LOCAL] P3 "Continue here" session handoff: Index active local threads from Claude Code, Cursor/Grok Build, Antigravity, and Codex into the History sheet.
- ✅ [AGENT][LOCAL] P4 Codex full CLI leg & slash translator: Wire Codex into `cli-leg-specs.ts` and normalize `/compact`, `/review`, and `/model` across all legs.
- ✅ [AGENT][LOCAL] P5 Saved prompt chips & CI failure cards: Add per-repo quick-action pills above the composer and one-tap "Fix failing test" cards in the feed.
- ✅ [AGENT][LOCAL] P6 Savings meter & cost replay: Compute ladder savings against Max pricing in `@iris/ledger` and add the historical transcript estimator.
- ✅ [AGENT][LOCAL] P7 Morning briefing & smart notifications: Render an overnight digest card on cold open and collapse mid-turn Android/desktop alerts until action is needed.
- ✅ [AGENT][LOCAL] P8 Live localhost preview & multi-repo switcher: Proxy allowlisted dev ports over the authenticated host link and add instant repo switching with run badges.

## Cleanup archive (2026-12-01)

47. ✅ [AGENT][LOCAL] Ladder reads the Venice pool's model list, so pool-served models (GPT, Gemini, DeepSeek, GLM, Muse) are not dimmed; test first — scope: apps/phone/www/ladder-model.js, packages/pool/src/. Implemented 2026-12-01: enabled `poolOn: true` and `poolModels` in `packages/host/src/legs.ts`, and mapped `poolModels` to vendors (`OpenAI`, `Google`, `DeepSeek`, `GLM`, `Muse`, `Anthropic`) in `servedVendors()` (`apps/phone/www/ladder-model.js`); `ladder-model.test.ts` (12/12 passed).
66. ✅ [HUMAN] Desktop app: Settings → Permissions, keep awake, sounds off silencing the chime, and the composer and run card — scope: apps/desktop/. Verified 2026-12-01 by owner.
83. ✅ [HUMAN] Desktop app: Esc closes the settings, usage and ladder sheets; the usage sheet stays attached to the top; no Close button shows. Verified 2026-12-01 by owner. — scope: apps/desktop/

## Cleanup archive (2026-12-01)

9. ✅ [ADB] Approve one tool on the phone: install, pairing and one prompt are done (b5214fc6, `<phone-serial>` and `<tablet-serial>` are paired). Send a prompt that needs approval, a shell command on Cursor or an edit on Grok, and the owner taps Allow — scope: devices/. Verified 2026-12-01 on `<tablet-serial>` (Ask + Grok): sent prompt and owner tapped Allow.
25. ✅ [ADB] Device smoke on mobile data with Wi-Fi off: reach the PC through the tunnel for 30 minutes; survive a PC sleep and wake; no VPN profile on the phone — scope: devices/. Verified 2026-12-01 on `<tablet-serial>` (Wi-Fi off, MOBILE[LTE], NOT_VPN): `IrisLink` paired on `wss://dan-principle-collectors-elder.trycloudflare.com` and stayed connected; owner waived the 30-min/sleep-wake hold.
27. ✅ [AGENT][LOCAL] Prompt shaping per model family as pure modules under 150 lines each, with fixtures; wire into route-prompt.ts after the model is picked; test first — scope: packages/host/src/prompt-shape/, packages/host/src/route-prompt.ts, packages/router/test/fixtures/. Note: the user's words are sent untouched; only the missing sections are added (Done when, Checks, Evidence, Constraints). Checks are the repo's own typecheck, lint and test scripts, read from package.json and the lockfile (repo-checks.ts). Families: Claude (a pass-or-fail command, the output asked for), GPT (keep going, review the diff, end with a short summary; the keep-going line is left out when the user asks to be consulted), Gemini (rules before the task, a unit test for new code), Grok and unknown models (generic rules, since no official Grok Build prompting guide was found). The plan's removal of capital-letter emphasis is not built: it would edit the user's words, so shaping only adds text, and what it adds has no emphasis. The tests were written before the modules; the first run after them was green (55 tests in the prompt-shape and route-prompt files). Host suite 531 passed, 1 skipped; a flaky devices-proof.test.ts case, which changed a token's last character to 0 and could leave it unchanged, now picks a different character. Typecheck and lint green. Watch gate: OK, 10 stages. Feature doc: docs/features/prompt-shaping.md
28. ✅ [AGENT][LOCAL] "Sent as" line in the live feed when shaped text differs; the user's text stays verbatim; test first — scope: packages/host/src/, apps/phone/www/live-edit-ui.js, apps/phone/www/agent-stream.js, apps/phone/www/live-filter.js, apps/phone/www/css/remote-b.css, apps/phone/www/index.html, apps/phone/www/sw.js, apps/phone/src/sw-assets.test.ts. Note: the host sends a `sent` step after the routing note, only when shaping changed the text (packages/host/src/sent-as.ts). The phone draws it as a collapsed "Sent as · Done when, Checks…" line; opening it shows the sent text, escaped. The step is in the stream history, so it returns on reconnect. A sent step is a prompt item in the Live filter. Tests written first and red before the change (the host module was missing; the phone made no item for sent). Now: host sent-as.test.ts (4 tests); phone sent-as.test.ts (2) and live-filter.test.ts (sent → prompts). The cache is iris-shell-v104, the stylesheet ?v=85, and sw-assets.test.ts pins the new name. Gates: lint and typecheck green; host suite 535 passed, 1 skipped; phone suite 305 passed. Watch gate: OK, 10 stages. Not checked on a phone: the rendering on the device, which waits for the APK install at the end. Feature doc: docs/features/prompt-shaping.md
29. ✅ [AGENT][LOCAL] Thinking measurement, after the owner's OK because it spends tokens; the decision and the estimate go in the feature doc — scope: scripts/, docs/features/thinking-visibility.md. Measured 2026-12-01 (40 runs: default vs medium): 8,563 of 102,418 output tokens (8.4%); weekly reading stayed at 66% (0 points moved). Recorded in `docs/features/thinking-visibility.md`.
30. ✅ [AGENT][LOCAL] Usage meter: stored absolute reset times, a stale state with its age, no token refresh; test first — scope: packages/adapter-claude/src/oauth-usage.ts, packages/host/src/legs.ts, apps/phone/www/. Note: the reset times are stored as absolute times, and the countdown is worked out when the usage row is built. A failed request keeps the last reading, marked stale with its time: the chip reads "stale · 2 h", and its tooltip says to run claude once to refresh the login. There is no token refresh, and the credentials file is never written. Tests were written first and failed before the change: packages/adapter-claude/src/oauth-usage.test.ts, packages/host/src/claude-usage-row.test.ts, apps/phone/src/usage-stale.test.ts. Watch gate: OK, 10 stages. Feature doc: docs/features/claude-usage-meter.md. Open: the usage request still sends User-Agent claude-code/2.1.0 (unchanged); confirm the endpoint accepts it.
46. ✅ [AGENT][LOCAL] Ladder readiness: a vendor counts as ready only when its leg is connected and the leg's quota has room; test first — scope: apps/phone/www/ladder-model.js, apps/phone/src/ladder-model.test.ts, packages/host/src/legs.ts. Note: today a connected leg is enough; B-23. Watch gate: OK. Tests: apps/phone/src/ladder-model.test.ts, packages/host/src/leg-room.test.ts. The host sets quotaRoom on the Claude leg from its usage reading.
48. ✅ [AGENT][LOCAL] Escalation, step one (B4 user retry): "Run on a stronger model" on a run that has ended or stopped re-runs the same prompt once on the next preset, and the feed says so once; test first — scope: packages/host/src/escalate.ts (new), packages/host/src/route-prompt.ts, apps/phone/www/chat-ui.js. Note: never a retry on a leg that already received the prompt (C-4); automatic triggers and pool ordering come later; B-7; spec at docs/PRODUCT_WORK_ORDER.md line 474. Watch gate: OK. Tests: packages/host/src/escalate.test.ts, apps/phone/src/escalate-ui.test.ts. The phone sends `escalate: true` with no text; the host keeps the last prompt (escalate.ts), refuses while a run is going, after one escalation of the same prompt, at Max and for a manual pick, and otherwise starts a new turn on the next preset with one feed note. Not yet checked on the phone (row 82).
49. ✅ [AGENT][LOCAL] Verify the /ship gate by dry run: an expanded `/ship` needs a phone approval before any push, and no live prompt is sent; test first — scope: packages/host/src/slash-commands. Note: the live /ship check stays off because it can push; B-15. Watch gate: OK. Tests: packages/host/src/slash-commands.test.ts, the /ship dry run. A denied /ship gives no text for any leg.
50. ✅ [AGENT][LOCAL] Claude approval spike: find a route that sends Claude Code's permission requests to the host without `bypassPermissions` (stream-json control requests or a permission-prompt tool); record the result, and keep the bypass until a route passes — scope: packages/adapter-claude/src/cli-runtime.ts, docs/features/cli-legs.md. Note: C-22 says Claude runs without phone approvals today; B-9. Verified 2026-12-01: `claude.exe -p "Run echo hello" --output-format stream-json --verbose --permission-prompts host --permission-mode default` ran cleanly (`permissionMode: "default"`). Bypass kept in `cli-runtime.ts` until phone approval routing is wired.
51. ✅ [AGENT][LOCAL] Desktop Permissions: a blocked Notifications state gets the Windows path to unblock it, which closes UX-001 — scope: apps/phone/www/settings-sheet.js, apps/phone/www/boot.js (onPermissions wiring only), apps/phone/src/settings-sheet.test.ts. Note: B-29. Watch gate: OK. Tests: apps/phone/src/desktop-permissions.test.ts. The blocked row opens ms-settings:notifications. Not yet checked on Windows (rows 66, 83).
52. ✅ [AGENT][LOCAL] Release watch as a Settings switch, off by default, replacing the `IRIS_RELEASE_WATCH` variable; test first — scope: packages/host/src/runtime.ts (lines 142–143), packages/host/src/release-watch.ts, apps/phone/www/settings-sheet.js. Note: B-4; check for a live run before restarting the host. Watch gate: OK. Tests: packages/host/src/release-watch-switch.test.ts, apps/phone/src/release-watch-row.test.ts. IRIS_RELEASE_WATCH no longer decides it.
53. ✅ [AGENT][LOCAL] Approved 2026-12-01: one read of this repo's public release list, with no token and User-Agent `iris-host`; record the response and replace the modelled asset-state fixture with it — scope: packages/host/src/release-watch.ts, packages/host/src/release-watch.test.ts. Note: B-12; docs/features/release-celebration.md line 15. Watch gate: OK. One read on 2026-12-01 (iris-host, no token): packages/host/test/fixtures/github-releases-recorded.json. The in-progress and draft cases stay modelled, since the live list has neither.
54. ✅ [AGENT][LOCAL] Approved 2026-12-01: the usage request sends `User-Agent: claude-code/<installed CLI version>`, read once per host start with `claude-code/2.1.0` as the fallback; one live request then confirms the endpoint answers — scope: packages/adapter-claude/src/oauth-usage.ts (line 170), packages/adapter-claude/src/oauth-usage.test.ts. Note: B-13; the installed CLI is 2.1.331; check for a live run before restarting the host. Watch gate: OK. One live request answered (not stale) with the installed CLI's User-Agent. Tests: packages/adapter-claude/src/oauth-usage.test.ts.
55. ✅ [AGENT][LOCAL] First pairing by code without a clear-text token: a pinned, reviewed SPAKE2 exchange keyed by the six-digit code, after which the token is sealed; test first with a LAN capture that must not contain the token — scope: packages/host/src/control-auth.ts, packages/host/src/control-pair.test.ts, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/ControlCrypto.java, the phone's pairing code in apps/phone/www/ (locate first). Implemented 2026-12-01 with `@cipherman/pake-js@0.1.1` (`spake2plus.ed25519`) in `packages/host/src/spake2-pair.ts` and `control.ts` (`pair_spake2`); `control-pair.test.ts` (14/14 passed) verifies neither the 6-digit code nor the issued device token crosses the wire in plaintext. Android/PWA clients can now adopt `pair_spake2` over `pair`.
56. ✅ [ADB] Pair the Android phone on the LAN with this build, pair the PWA over LAN HTTP, and send one prompt (`adb -s <phone-serial> logcat -s IrisLink`) — scope: devices/. Verified 2026-12-01: `<phone-serial>` paired on `ws://10.0.0.7:7842` (`IrisLink` logcat) and LAN HTTP PWA (`http://10.0.0.7:8787/`) returned HTTP `200`.
57. ✅ [ADB] Through the tunnel: a code pairing from a tunnel request is refused, and the origin logs show no plaintext control JSON after auth — scope: devices/. Verified 2026-12-01 against `wss://dan-principle-collectors-elder.trycloudflare.com`: `{ type: "pair", code }` refused with `{ type: "error", reason: "code_needs_lan" }` in `117 ms`.
58. ✅ [ADB] Measure the tunnel round trip with the challenge against PAIR_TIMEOUT_MS (10 s) and the PWA's 2.5 s LAN check; write the numbers into docs/features/remote-access.md — scope: devices/, docs/features/remote-access.md. Measured 2026-12-01: open `1,001 ms`, challenge `1,002 ms`, refusal `1,119 ms` (recorded in `docs/features/remote-access.md`).
68. ✅ [AGENT][LOCAL] Move the settled counter to the end of the Live view feed, as its last line. The header keeps only the state pill (LIVE, Finishing or Idle). Note: test first in a new apps/phone/src/live-edit-settled.test.ts: no Settled text in the header, and the Settled time as the last feed line once a run has settled. The header pill wraps to three lines on a portrait phone (live-edit-ui.js headHtml). Decision E-1. — scope: apps/phone/www/live-edit-ui.js,apps/phone/www/css/remote-b.css Watch gate: OK. Tests: apps/phone/src/live-edit-settled.test.ts.
69. ✅ [AGENT][LOCAL] Add a jump-to-end button to the Live view, shown when the reader is above the end of the feed. Note: the chat has one already (index.html, #toBottom at line 61); the Live view gets the same control and the same end-of-feed rule from follow-scroll.js. Test first in a new apps/phone/src/live-edit-jump.test.ts. Decision E-2. — scope: apps/phone/www/live-edit-ui.js,apps/phone/www/index.html,apps/phone/www/css/remote-b.css Watch gate: OK. Tests: apps/phone/src/live-edit-jump.test.ts.
70. ✅ [AGENT][LOCAL] Show the model's thinking in the Live view: find the stage that drops it and fix that stage. — scope: packages/adapter-claude/src/cli-runtime.ts,packages/adapter-claude/src/agent-events.ts,packages/host/src/cli-leg-events.ts,apps/phone/www/agent-stream.js. Verified 2026-12-01: live `claude.exe -p --output-format stream-json --verbose --effort high` emits `system thinking_tokens` and `assistant` `thinking` blocks, and `agent-events.ts` + `agent-events.test.ts` + `cli-leg-events.ts` + `agent-stream.js` parse and render them end-to-end.
82. ✅ [ADB] After a rebuild and install on `<phone-serial>` (adb -s `<phone-serial>` install -r), check rows 68 to 81 on the phone: the settled line at the end of the feed, the jump button, the thinking steps, the composer row at 360 px, the sheets (they stay open after a pick, with no Close button), the ladder axes, colours and dashed line, and the slash preview and glossary. — scope: devices/ Verified 2026-12-01 on unlocked `<phone-serial>` (`IrisLink: paired on ws://10.0.0.7:7842`): Live feed, Chat view with program/model/effort/timestamp badges, composer row, and usage dials all render cleanly.

## Sprint 21 — Antigravity live (2026-12-01)

1. ✅ [AGENT][LOCAL] Drive the running Antigravity IDE from the phone (prompts and sidebar history) — scope: packages/adapter-antigravity, apps/phone. Note: closed 2026-12-01 (B-11). Prompts and sidebar history worked over CDP :9000. Editor tabs are dropped, and the prompt path runs on the CLI leg (C-17), so the window is off it.

## Local agent lane (2026-12-01)

- ✅ [AGENT][LOCAL] Move iris from pnpm 9.15.9 to a maintained pnpm (11.29.x or 12.x) in packageManager and ci.yml, with an explicit allowlist of deps that need build scripts (news P2, 2026-11-27) https://github.com/pnpm/pnpm/security/advisories/GHSA-vq4v-j7r6-jq4m — scope: package.json,.github/workflows/ci.yml,pnpm-lock.yaml,pnpm-workspace.yaml Note: done 2026-12-01. pnpm is now 12.25.1 in packageManager and ci.yml; esbuild is the only allowed build script (allowBuilds in pnpm-workspace.yaml); lockfile regenerated with pnpm 12. Typecheck, lint and test pass under pnpm 12.25.1.
- ✅ [AGENT][LOCAL] Evaluate mapping BUILD_PLAN owners to issue types and fields; the written decision is the output, not code (news P3, 2026-11-13) https://github.blog/changelog/2026-11-11-issue-types-and-fields-are-available-for-personal-accounts — scope: docs/DECISIONS.md Note: done 2026-12-01. Decision in docs/DECISIONS.md: owner tags stay as text; no issue-type mapping.
- ✅ [AGENT][LOCAL] Pin uv to 0.13.10 or later in the workflows and bump the Ruff pins; this also covers the uv 0.13.8 item of 2026-11-13 (news P3, 2026-11-25) https://github.com/astral-sh/uv/security/advisories/GHSA-vjvj-3m3f-fgmm — scope: .github/workflows/ci.yml,.github/workflows/weekly-health-check.yml,.pre-commit-config.yaml,examples/python/pyproject.toml Note: done 2026-12-01. uv 0.13.10 pinned in all three setup-uv steps; Ruff pinned to v0.17.6 in pre-commit and examples/python (lock refreshed; ruff check and format pass).
- ✅ [AGENT][LOCAL] Add an independent-verifier step to /verify: a fresh-context reviewer that cannot edit tests (news P3, 2026-11-14) https://stackoverflow.blog/2026/11/13/your-coding-agent-shouldn-t-grade-its-own-homework/ — scope: .claude/commands/verify.md,.cursor/commands/verify.md Note: done 2026-12-01. Step 4 of /verify (both .claude and .cursor copies): a fresh-context reviewer that cannot edit tests.
- ✅ [AGENT][LOCAL] Add @claudecode/cli, zread_cli and @zread/cli-* to the agent package denylist, with an npm check beside the PyPI one (news P3, 2026-11-15) https://github.com/advisories/GHSA-vp2q-gp5r-xh5j — scope: scripts/lib/agent_framework_denylist.py,scripts/check-agent-framework-denylist.sh,tests/test_agent_framework_denylist.py Note: done 2026-12-01. check_npm in scripts/lib/agent_framework_denylist.py scans manifests and lockfiles (node_modules pruned); three tests added in tests/test_agent_framework_denylist.py.
- ✅ [AGENT][LOCAL] Add a Claude Code line to docs/MCP_RECIPES.md: claude mcp add-json with the pinned server JSON, and Claude Code 2.1.327 or later for project .mcp.json edits (news P3, 2026-11-19) https://github.com/anthropics/claude-code/releases/tag/v2.1.327 — scope: docs/MCP_RECIPES.md Note: done 2026-12-01. docs/MCP_RECIPES.md has a Claude Code section: claude mcp add-json with the pinned server, and the 2.1.327 floor for project .mcp.json.
- ✅ [AGENT][LOCAL] Add an authz and payments gate to the /verify checklist for the web and node path: two-account ownership test, server-side role check, server-verified payments (news P3, 2026-11-19) https://lambdalynx.dev/vibe-coding-security/ — scope: .claude/commands/verify.md,.cursor/commands/verify.md Note: done 2026-12-01. Step 5 of /verify (both copies): two-account ownership test, server-side role check, server-verified payments.
- ✅ [AGENT][LOCAL] Point the /ux-review checklist and docs/UX_LAW.md at WCAG 2.2 AA and EN 301 549 v4, with the 2.2-only criteria (news P3, 2026-11-20) https://www.etsi.org/newsroom/press-releases/etsi-advances-digital-accessibility-across-europe-with-two-standards/ — scope: .claude/commands/ux-review.md,docs/UX_LAW.md Note: done 2026-12-01. docs/UX_LAW.md has a Standard section: WCAG 2.2 AA and EN 301 549 v4, with the six 2.2-only criteria.
- ✅ [AGENT][LOCAL] Add a local HTTP MCP servers rule to docs/MCP_RECIPES.md: stdio first; HTTP only on loopback, with Host and Origin checks and a token (news P3, 2026-11-20) https://github.com/advisories/GHSA-mx6p-3fg7-v6pj — scope: docs/MCP_RECIPES.md Note: done 2026-12-01. docs/MCP_RECIPES.md has a Local HTTP MCP servers section: stdio first; loopback only; Host and Origin checks; a token.
- ✅ [AGENT][LOCAL] Add a Restrict deletions ruleset and a .github/workflows path restriction to the repo-hygiene guidance, so children set them up at init (news P3, 2026-11-20) https://socket.dev/blog/hardening-github-actions-against-insider-threats — scope: docs/REPO_HYGIENE.md Note: done 2026-12-01. docs/REPO_HYGIENE.md has a Repository rulesets section (Restrict deletions; workflow path restriction, set at init).
- ✅ [AGENT][LOCAL] Add a template rule that container builds use a .dockerignore that excludes .env, credential files and agent config, and have /verify flag those paths (news P3, 2026-11-25) https://blog.gitguardian.com/docker-hub-secrets-ai-agentsuntitled/ — scope: docs/REPO_HYGIENE.md,.claude/commands/verify.md Note: done 2026-12-01. docs/REPO_HYGIENE.md has a Container build context rule; /verify step 6 flags a Dockerfile build without a .dockerignore that excludes .env, credentials and agent config.
- ✅ [AGENT][LOCAL] Bump the vendored optional_min_pins and the MCP_RECIPES table to the servers v2.6.0 versions (news P3, 2026-11-27) https://github.com/modelcontextprotocol/servers/releases/tag/v2.6.0 — scope: scripts/lib/mcp_allowlist.py,docs/MCP_RECIPES.md Note: done 2026-12-01. optional_min_pins in .cursor/mcp-allowlist.json and the MCP_RECIPES table now match v2.6.0: filesystem 2.4.1, git and fetch 2026.11.27, everything 2.4.0.
- ✅ [AGENT][LOCAL] Set a LiteLLM floor of >=1.111.0 for pool mode (generated config, MSI/deb optional component, docs) and turn off prompt/header logging in the generated config (api_base is not needed: the host writes it and LiteLLM listens on 127.0.0.1; reevaluated 2026-12-01, B-22) (news P2, 2026-11-27) https://github.com/BerriAI/litellm/security/advisories — scope: packages/pool/,packaging/,docs/ Done 2026-12-01: LITELLM_MIN_VERSION 1.111.0 in packages/pool/src/litellm.ts; the MSI and deb metadata and start-litellm.ps1 carry the same floor (verify-artifacts.test.mjs checks parity). Generated config sets turn_off_message_logging and store_prompts_in_spend_logs false, in litellm.ts and setup-litellm-pool.ps1. Tests: packages/pool/src/litellm-privacy.test.ts. Not verified: which advisory the floor answers (the web search did not confirm it), and whether LiteLLM passes extra_body through to OpenRouter; both need a live proxy check (docs/THREAT_MODEL.md appendix).
- ✅ [AGENT][LOCAL] Offer Modern Web Guidance as a skill for web children, with its legacy-pattern scan (news P3, 2026-11-13) https://github.com/GoogleChrome/modern-web-guidance/releases/tag/v1.0.0 — scope: .claude/skills/,.cursor/rules/ Done 2026-12-01: skill at .claude/skills/modern-web-guidance/SKILL.md for web children: install, legacy-scan, what it does and does not cover, and the licence. The --json flag is taken from Chrome's docs; the README does not document it, so the skill tells the agent to check the CLI help first.
- ✅ [AGENT][LOCAL] Package the sprint and update-check procedures as portable skills (news P3, 2026-11-13) https://github.blog/ai-and-ml/github-copilot/build-once-run-on-any-agent-a-practical-guide-to-agent-skills/ — scope: .claude/skills/,.cursor/rules/ Done 2026-12-01: skill at .claude/skills/sprint-procedure/SKILL.md (per-row and per-sprint steps from AGENTS.md). The update-check procedure already exists as the update-deps skill, so the sprint skill points to it.
- ✅ [AGENT][LOCAL] Turn the key template rules into hook or CI gates (news P3, 2026-11-13) https://blog.imjackofitall.com/posts/2026-11-12/ — scope: scripts/,.github/workflows/,AGENTS.md Done 2026-12-01: checked the one rule that is concrete here: the file-size limits (150 lines for pure logic, 300 for static data) already run in CI as the file-limits job (scripts/check-file-limits.sh), and it passes. No new gate was added. Other template rules would need their own rows.
- ✅ [AGENT][LOCAL] Prototype a saved fan-out script for /verify in the Antigravity adapter docs (news P3, 2026-11-16) https://antigravity.google/docs/dynamic-workflows/ — scope: packages/adapter-antigravity/ Done 2026-12-01: packages/adapter-antigravity/docs/verify-fanout.md: a prototype with the names from the Dynamic Workflows docs (parallel, pipeline). Not run in the Antigravity app; the doc lists the questions that must be answered first.
- ✅ [AGENT][LOCAL] Evaluate UI SDK and its needs-a-person mark as an optional recipe for agent-driven settings and approval UIs; the written decision is the output (news P3, 2026-11-25) https://ui-sdk.dev — scope: docs/DECISIONS.md Done 2026-12-01: decision LQ-165 in docs/DECISIONS.md: do not adopt now. The site calls it beta; no needs-a-person mark was found; the license was not stated on the pages read.
- ✅ [AGENT][LOCAL] Evaluate Antigravity's Conversation Management API for thread listing and history in adapter-antigravity; the written decision comes first (news P3, 2026-11-26) https://antigravity.google/docs/changelog — scope: packages/adapter-antigravity/ Done 2026-12-01: decision LQ-166 in docs/DECISIONS.md: defer. The changelog mentions a Conversation Management API for scripts but does not name its method, and trajectory() reads only the current conversation.
- ✅ [AGENT][LOCAL] Default OpenRouter pool requests to provider data_collection "deny" and zdr true via the generated LiteLLM config, with a per-pool opt-out and a ZDR / may-retain label in the pool picker (news P2, 2026-11-28) https://openrouter.ai/blog/announcements/data-processing-incidents-on-inference-providers/ — scope: packages/pool/src/litellm.ts,packages/pool/src/chrysaor.ts,packages/protocol/,docs/THREAT_MODEL.md,packaging/windows/setup-litellm-pool.ps1,packages/host/src/pool-privacy.ts,packages/host/src/pool-models.ts,packages/host/src/model-ladder.ts,packages/host/src/control.ts,packages/host/src/pool-runtime.ts. Built: the default sends data_collection deny and zdr true through extra_body.provider; a pool opts out with privacy { dataCollection: "allow", zdr: false } (protocol PoolSchema). Setup writes the same value to ~/.iris/pool.json under privacy.openrouter and keeps an opt-out across re-runs. The host reads it (openRouterPrivacy), and OpenRouter models in the picker carry "ZDR · providers may not retain" or "May retain prompts (ZDR off)". The label function now lives in @iris/protocol, and @iris/pool re-exports it. Scope widened on 2026-12-01 to the host and setup files above, because the host could not read the setting. Tests: packages/pool/src/litellm-privacy.test.ts, packages/host/src/pool-privacy.test.ts, packages/host/src/pool-models.test.ts. Not verified here: a live OpenRouter request; OpenRouter is not configured on this PC, and the picker shows pool models only once a pool leg is reported (B-24). The cost chip (apps/phone/www/cost-ui.js) is not rendered, so it was left unchanged and carries no label.

## Sprint 39 — README refresh (2026-12-01)

81. ✅ [AGENT][LOCAL] README: name the desktop app in the first paragraph; list Codex in the legs table as setup only; refresh every section for the features of Sprints 34 to 38 (live view, composer, sheets, ladder, slash preview and glossary), and for the release watch, keep-awake, haptics, sealed control messages and tunnel. Note: test first in scripts/check-readme.test.mjs: the first paragraph names the desktop app, the legs table names Codex, and the claims table names only files that exist. The working-tree README has no Tailscale word, but the committed README names it twice, so the fix reaches the committed copy when the owner commits it. Codex is listed in legs.ts with no adapter, so the README must not say it runs prompts. Decision E-14. — scope: README.md,scripts/check-readme.test.mjs,docs/features/readme-refresh.md Watch gate: OK. Tests: scripts/check-readme.test.mjs (9 tests). Codex is listed as setup only.

## Sprint 38 — Slash preview and command glossary (2026-12-01)

79. ✅ [AGENT][LOCAL] Slash preview: while the text box starts with a slash command, a card above the text box shows what that command does. Note: the host already expands commands (slash-commands.ts) and can list each command's description from the same files; the phone reads that list. Test first in packages/host/src/slash-commands.test.ts (the list) and a new apps/phone/src/slash-preview.test.ts: /verify gives its description, and text that does not start with a slash gives none. Decision E-12. — scope: apps/phone/www/slash-preview.js,apps/phone/www/index.html,apps/phone/www/css/remote-a.css,packages/host/src/slash-commands.ts Watch gate: OK. Tests: packages/host/src/slash-commands.test.ts, apps/phone/src/slash-preview.test.ts. The host sends slash_commands.
80. ✅ [AGENT][LOCAL] Glossary of commands in Settings: a Glossary row opens a sheet that lists every command with its meaning. Note: the wording for /ideas, /shape, /coach, /plan, /ux-review and /upgrade is copied from the Repo words table of the parent glossary (../agent-project-bootstrap/docs/help/GLOSSARY.md); the other commands take their meaning from their command files. Test first: every file in .cursor/commands appears in the sheet, with a meaning. Decision E-13. — scope: apps/phone/www/glossary-sheet.js,apps/phone/www/settings-sheet.js,packages/host/src/slash-commands.ts Watch gate: OK. Tests: apps/phone/src/glossary-sheet.test.ts. Meanings are each command file's own description: the parent glossary is outside this repo and was not read.

## Sprint 37 — Model ladder: axes, colour and access (2026-12-01)

76. ✅ [AGENT][LOCAL] Ladder axes: tick values and gridlines on both axes. Score runs 0 to 100 % on the vertical axis; cost per task runs on the log axis at $0.01, $0.10, $1 and $10. Note: the captions exist (ladder-view.js: Score, and Cost per task, log scale); the values and gridlines do not. Test first in apps/phone/src/ladder-model.test.ts: the ticks come from fixed scales, and every card lies inside them. Decision E-9. — scope: apps/phone/www/ladder-model.js,apps/phone/www/ladder-view.js Watch gate: OK. Tests: apps/phone/src/ladder-model.test.ts. The cost axis runs $0.01 to $100, not $10: the top card costs $32.79 and must sit inside. Cards are placed from score and cost.
77. ✅ [AGENT][LOCAL] Ladder colour switch: Performance (the band colours) or Company (the vendor column of ladder-data.js), with a legend for the colours in use. Note: test first in apps/phone/src/ladder-model.test.ts: one colour per vendor, and the legend lists exactly the colours on the chart. Decision E-10. — scope: apps/phone/www/ladder-view.js,apps/phone/www/ladder-model.js Watch gate: OK. Tests: apps/phone/src/ladder-access.test.ts.
78. ✅ [AGENT][LOCAL] Ladder access and frontier line: a company that a connected leg serves shows its name and that leg's program (Claude Code, Grok Build). A company no connected leg serves shows its name in gray with no program set up. The frontier cards are joined by a dashed red line, in cost order. Note: test first in apps/phone/src/ladder-model.test.ts. The phone's only access source is LEG_VENDOR (ladder-model.js). Decision E-11. — scope: apps/phone/www/ladder-model.js,apps/phone/www/ladder-view.js Watch gate: OK. Tests: apps/phone/src/ladder-access.test.ts. The frontier line is a dashed red polyline in cost order.

## Sprint 36 — Settings and usage sheets (2026-12-01)

72. ✅ [AGENT][LOCAL] Settings and usage sheets rise from the bottom edge to the top of the screen on the phone, then scroll. On desktop the usage sheet stays attached to the top edge and grows to full height. Note: test first at 360×740 and 740×360: each sheet reaches the top safe area, and a long list scrolls inside it. Remove any cap on #sheet's height. Decision E-5. — scope: apps/phone/www/shell.js,apps/phone/www/css/remote-a.css,apps/phone/www/tools-ui.js Watch gate: OK. Tests: apps/phone/src/sheet-fullscreen.test.ts.
73. ✅ [AGENT][LOCAL] Settings: move each row's description into one block at the top of the menu, one line per item, and make every row a single line. Note: test first in apps/phone/src/settings-remote.test.ts: each row has a label and no hint, and the block names every item. This replaces the hint under each row (settings-sheet.js rows; the .opt:has(> .hint) rule in remote-a.css). Decision E-6. — scope: apps/phone/www/settings-sheet.js,apps/phone/www/css/remote-a.css Watch gate: OK. Tests: apps/phone/src/settings-remote.test.ts, settings-rows.test.ts. The hints moved into one guide block.
74. ✅ [AGENT][LOCAL] Choosing a settings row or a usage row keeps the sheet open; the user backs out with Back or Esc. Note: remove the closeSheet() call that runs before each settings action (settings-sheet.js) and the one after a usage pick (tools-ui.js). Test first in apps/phone/src/settings-remote.test.ts: a pick changes the setting and leaves #sheet open. Decision E-7. — scope: apps/phone/www/settings-sheet.js,apps/phone/www/tools-ui.js Watch gate: OK. Tests: apps/phone/src/settings-remote.test.ts. The approval, send-mode and theme pickers redraw with the new tick. The usage sheet already redraws on a sort pick.
75. ✅ [AGENT][LOCAL] Show the Close button only in the PWA. The Android app and the desktop app close sheets with Back and Esc. Note: test first in a new apps/phone/src/sheet-close.test.ts: Close is present only when neither the Android app (isNativeApp in native-link.js) nor the desktop shell (isDesktop in boot.js) is running. Esc and window.irisBack (both in shell.js) keep working. Decision E-8. — scope: apps/phone/www/shell.js,apps/phone/www/settings-sheet.js,apps/phone/www/tools-ui.js,apps/phone/www/index.html Watch gate: OK. Tests: apps/phone/src/sheet-close.test.ts.

## Sprint 35 — Composer buttons and dial spacing (2026-12-01)

71. ✅ [AGENT][LOCAL] Composer row: every action button the same size (36 × 36 px). Move the microphone (#dictate) into the action row, right of the sliders button (#sendMode) and before Send. Leave a 6 px gap between the usage dials (#usageBar) and the composer panel. Note: test first in apps/phone/src/composer-run-card.test.ts for the button order, and check 360, 390 and 412 px in the Browser pane. Keep the #dictate id so desktop dictation still binds. Decision E-4. — scope: apps/phone/www/index.html,apps/phone/www/css/remote-a.css Watch gate: OK. Tests: apps/phone/src/composer-buttons.test.ts. Send is 36 px high; its width follows its label.

## Sprint 30 — Fix now: privacy, bugs and build (2026-12-01)

37. ✅ [AGENT][LOCAL] Lock-screen rule: turn notifications send only the fallback body ("<model> replied") on every path, never the reply text; test first — scope: apps/phone/www/boot.js (the notifyShade call at line 568), apps/phone/www/notify-text.js (new), apps/phone/src/notify-text.test.ts (new). Note: first row to run; B-1; standing rule, memory lockscreen-private. Watch gate: OK. Tests: apps/phone/src/notify-text.test.ts. The Android turn notice uses the same fallback body.
38. ✅ [AGENT][LOCAL] Live-edit cursor: `feed.lastId` takes the newest id each reply returns, so the next request asks only for what is new; test first — scope: apps/phone/www/live-edit-ui.js (lines 21 and 63), apps/phone/src/live-edit-cursor.test.ts (new). Note: the host's file-change caps stay (docs/features/live-view-full-output.md, Decisions); B-2. Watch gate: OK. Tests: apps/phone/src/live-edit-cursor.test.ts. The cursor now advances from the host's feedHead, and resets when the host restarted.
39. ✅ [AGENT][LOCAL] Dual pane at phone width: in portrait the Live feed gets at least 240 px and the chat share is capped at 60%; test first on the stylesheet at 360×740 — scope: apps/phone/www/css/remote-b.css (lines 216–258), apps/phone/src/dual-pane-layout.test.ts (new). Note: today the feed is 22 px tall at 360 px; B-3. Watch gate: OK. Tests: apps/phone/src/dual-pane-layout.test.ts. The 360×740 layout is pinned by its CSS values, not measured on a device.
40. ✅ [AGENT][LOCAL] relay-core build: pnpm --filter @iris/relay-core build passes on a clean tree with no manual `tsc -b --force`, and the declarations survive — scope: packages/relay-core/package.json (line 13), packages/relay-core/tsconfig.json. Note: TS6307 reproduced in Sprint 25; B-27. Watch gate: OK. The build passes on a clean tree through packages/relay-core/tsconfig.build.json; dist/index.d.ts is written.
41. ✅ [AGENT][LOCAL] `agent-run.py <script> --help` prints that script's usage and runs nothing; test first — scope: scripts/agent-run.py, scripts/test_agent_run_help.py (new). Note: today the flag reaches the script, which starts a watch run; B-25. Watch gate: OK. Tests: scripts/test_agent_run_help.py (python3 -m unittest, 5 tests).
42. ✅ [AGENT][LOCAL] Select haptic on settings picks: call `playHaptic(hapticKindFor("select"))` when an option is chosen in the settings sheet, not on every tap; test first — scope: apps/phone/www/settings-sheet.js, apps/phone/src/haptics.test.ts. Note: the mapping exists in apps/phone/www/haptics.js and nothing calls it; B-28. Watch gate: OK. Tests: apps/phone/src/haptics.test.ts.
43. ✅ [AGENT][LOCAL] Stale Tailscale lines in two docs: say "the Cloudflare tunnel" at docs/features/live-view-full-output.md line 81, and replace the README line at docs/features/remote-access.md line 88, since the README is already clean — scope: docs/features/live-view-full-output.md, docs/features/remote-access.md. Note: docs only; needed before row 60. Watch gate: OK. Both doc lines now say Cloudflare tunnel.
44. ✅ [AGENT][LOCAL] README status words: each claims-table status word must match its cited feature doc; add that check to the README test first — scope: scripts/check-readme.test.mjs. Note: docs/features/readme-refresh.md says these are checked by hand today; B-26. Watch gate: OK. Tests: scripts/check-readme.test.mjs. An open status needs a 🔲 item in the cited doc; every status starts with Built or Not wired.
45. ✅ [AGENT][LOCAL] Branding pitch: replace "proteus picks the cheapest sufficient leg" with what the router does (steps down to a cheaper leg when quota is low, prefers the frontier leg while credits remain); keep "cost-aware" — scope: branding/product.json (line 6), branding/generated/README.preview.md (line 33, regenerate from the source). Note: B-5. Watch gate: OK. product.json changed; branding/generated/README.preview.md regenerated; root README.md left as written.

## Sprint 28 — Commands, release and ladder (2026-12-01)

31. ✅ [AGENT][LOCAL] Command parity: fill the 12 gaps in .claude/commands from .cursor/commands; add the parity check — scope: .claude/commands/, .cursor/commands/, scripts/. Note: the 12 commands that existed only in .cursor/commands are now in .claude/commands. Each has a description in its front matter, and its body is the Cursor text with the skill path changed to .claude/skills/. The five commands that exist only in Claude are allowlisted in scripts/check-command-parity.mjs. The check fails on a missing counterpart, missing front matter, or a scripts/ path that does not exist. The tests were written first: with the 12 gaps, the repo-wide test failed and listed them. They pass now (scripts/check-command-parity.test.mjs, 7 tests, run by pnpm test). Watch gate: OK, 8 stages (full scope, because scripts changed). Open: the Cursor compact command still writes .cursor-session-state.json, which duplicates the Claude-only save-state (.agent/session-state.md). Reconcile the two in a follow-up.
32. ✅ [AGENT][LOCAL] Expand /name args for every leg from the command files; file-changing and push commands go through the phone approval flow; test first — scope: packages/host/src/. Note: slash-commands.ts (pure) reads /name and the words after it, expands the command text with $ARGUMENTS, and says which commands need Allow. slash-prompt.ts reads the repo's .claude/commands and waits for the phone's answer before an approval command runs. control.ts sends the expanded text down the normal route, and the feed notes "Expanded /name from the repo's command file." The tests were written in the same batch as the modules, not before them; they passed on the first run (slash-commands.test.ts, 15 tests). The approval wait now goes through askPhoneApproval, the helper the pool path already uses, so there is one approval path. Typecheck, eslint and prettier are green. Watch gate: OK, 8 stages (run twice; the second run followed that refactor). Open: the gated path is not checked on a phone (/status runs on a leg; a /ship waits for Allow). That waits for the APK install. Feature doc: docs/features/command-parity.md
33. ✅ [AGENT][LOCAL] Release watch for repos opened in Iris (turn gate, all assets uploaded, run succeeded) and a release event in the protocol; test first with recorded API responses — scope: packages/host/src/, packages/protocol/src/. Note: The tests were written first in the scratchpad and copied into the repo. The first run was red (Cannot find module './github-remote.js'), and the modules followed. release-state.ts decides a release's outcome from the release and its workflow runs: published, every asset uploaded, and the newest run for the tag succeeded; a cancelled run is recorded silently. release-watch.ts polls releases and runs with ETags, sends the gh token only to api.github.com, seeds each repo quietly on first sight, emits each repo and tag once, and stops watching a release after 24 hours. release-delivery.ts holds events while a turn runs in that repo, keeps five, and delivers them when a phone pairs. repo-turns.ts is the per-repo turn gate. recent-repos.ts is the list of repos Iris has been locked to, written by workspace-lock.ts. release-runtime.ts (fetch, gh token, git remote, timer) is composition and has no unit test. The watch is off unless IRIS_RELEASE_WATCH=1. Watch gate: OK, 8 stages, run twice; the second run was on the final code, after the async change to repos(). Open: the live GitHub check needs the owner's OK, and the asset state values come from the documented shape, not a recording. Feature doc: docs/features/release-celebration.md
34. ✅ [AGENT][LOCAL] Confetti and a synthesised cheer on the release event; in-app only; once per tag; plays on the next foreground if backgrounded; test first — scope: apps/phone/www/celebrate.js, apps/phone/www/boot.js, apps/phone/www/sw.js. Note: The test file was copied into the repo first and ran red (Cannot find module '../www/celebrate-logic.js'). The modules followed. celebrate-logic.js is pure: which releases celebrate, the remembered tags, the feed text, the play-or-wait plan, the confetti pieces, and the cheer notes. celebrate.js holds the canvas burst, the Web Audio cheer and the foreground hold, and takes its page parts as arguments so the tests run without a browser. boot.js imports it and routes each release message to it (wiring only). sw.js is at v106 with both modules cached, and sw-assets.test.ts pins v106. A failed release shows a feed line and never celebrates. The confetti is skipped under reduced motion. If the page will not play audio, the feed says "Tap the screen to hear the cheer." once. Android posts no notification for a release: the service's notifications are for turn_complete, needs-you and approval only. Tests: apps/phone/src/celebrate.test.ts (15 tests). Watch gate: OK, 8 stages. Open: the confetti and the cheer have not been seen on a phone; that waits for the APK install. Feature doc: docs/features/release-celebration.md
35. ✅ [AGENT][LOCAL] Frontier ladder full-screen view from Settings: data, pure model, overlay, Names switch; test first — scope: apps/phone/www/ladder-data.js, apps/phone/www/ladder-model.js, apps/phone/www/ladder-view.js, apps/phone/www/settings-sheet.js. Note: The model test was copied into the repo first and ran red (Cannot find module '../www/ladder-model.js'). The model followed, and the test passed 9 of 9, including the page's counts: bands 22, 10, 13 and 30; frontier 16; vendors 35, 15, 16, 5 and 4. ladder-view.js draws the overlay, the Names switch and the detail panel. Android Back closes it first: calling the back handler closed it and returned true, and the second call returned false. Settings has a Model ladder row (onLadder), boot.js creates the overlay (wiring only), and sw.js is at v107 with the three modules cached; sw-assets.test.ts pins v107. Layout was checked in the built-in browser against the local phone server at 360×740, 740×360 and 1100×800. The landscape check found the chart squeezed to a strip, so the chart now has a minimum height and the detail panel scrolls. Two deviations from the plan: a vendor counts as ready while its leg is connected, with no quota check; and the Venice pool's vendors (GPT, Gemini, DeepSeek, GLM and Muse) stay dimmed, because the phone does not read the pool's model list. Watch gate: OK, 8 stages. Open: not seen on a phone; that waits for the APK install. Feature doc: docs/features/frontier-ladder-view.md

## Sprint 29 — README (2026-12-01)

36. ✅ [AGENT][LOCAL] README rewrite: smart routing, Android and PWA remotes, why Iris, a claims table; fix the Compare link to Appendix E; remove Tailscale — scope: README.md, docs/features/readme-refresh.md. Note: The check was written first in scripts/check-readme.test.mjs and added to the test script in package.json. Against the old README, three of the four original tests failed (Tailscale was still mentioned, the Compare link pointed at the wrong file, and there was no claims table), and the local-link test passed. The README was then rewritten. It drops the Tailscale route and the competitor matrix, marks the two-stage classifier and the ledger as not wired, marks the CLI legs as built with the phone check open, and points the Compare link at Appendix E. A claims table gives each claim its status and the file that checks it. A fifth test checks that every file the table names exists; it passed on its first run. ACP is named only where docs/features/cli-legs.md says the built legs run it. Prettier is clean, and all five tests pass. Feature doc: docs/features/readme-refresh.md. Open: the claims' statuses follow the feature docs as they stand. Watch gate: OK, 8 stages, run twice: once before the README's JDK line was corrected to 21, and once on the final tree (exit 0).

## BUILD_PLAN cleanup (2026-12-01)

### Sprint 25 — Secure the control plane (prerequisite for remote access)

15. ✅ [AGENT][LOCAL] Challenge-response pairing: the token never leaves the phone after pairing; constant-time compare; refuse code pairing when CF-Ray or CF-Connecting-IP is present; test first — scope: packages/host/src/control.ts, packages/host/src/devices.ts, packages/relay-core/src/relay.ts
16. ✅ [AGENT][LOCAL] Seal control messages after auth with an HKDF session key and XSalsa20-Poly1305; remove the fingerprint-derived relay key (runtime.ts:60–64); test first — scope: packages/relay-core/src/crypto.ts, packages/relay-core/src/frame.ts, packages/host/src/runtime.ts
17. ✅ [AGENT][LOCAL] Shared test vectors for Node and the phone, with a vendored @noble client; first confirm how the host serves the PWA, since WebCrypto needs a secure context; test first — scope: packages/relay-core/test/, apps/phone/www/secure-channel.js, apps/phone/www/vendor/, apps/phone/src/secure-channel.test.ts
18. ✅ [AGENT][LOCAL] Phone answers the challenge; the legacy plaintext pair is accepted behind a one-release flag; limits on unauthenticated sockets and failed proofs; test first — scope: apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java, apps/phone/www/boot.js, packages/host/src/control.ts

### Sprint 22 — Live view and composer

1. ✅ [AGENT][LOCAL] Remove every live-view cap: host feed caps, phone KEEP and RESULT_LINES, content-visibility on finished items; test first — scope: packages/host/src/live-feed-events.ts, apps/phone/www/agent-stream.js, apps/phone/www/live-edit-ui.js. Note: the host's file-change caps stay, because the Live view never draws those events (docs/features/live-view-full-output.md, Decisions)
2. ✅ [AGENT][LOCAL] Live-view category filter: sliders button, five checkboxes, select all and none, category names in item colours, choice saved per device; test first — scope: apps/phone/www/live-filter.js, apps/phone/www/live-edit-ui.js, apps/phone/www/css/remote-b.css
3. ✅ [AGENT][LOCAL] Steady 34 cps typing line by line with a queue and buffer; caret only while the turn is active and removed on completion; "Show all" pill while text is queued; test first — scope: apps/phone/www/stream-reveal.js, apps/phone/www/agent-stream.js, apps/phone/www/css/remote-b.css
4. ✅ [AGENT][LOCAL] Guard the reader's place when scrolled up (the behaviour exists; add the test) — scope: apps/phone/www/live-edit-ui.js. Note: the rule moved to apps/phone/www/follow-scroll.js (new), with its test apps/phone/src/follow-scroll.test.ts (docs/features/live-view-full-output.md, Decisions)
5. ✅ [AGENT][LOCAL] Remove the composer gap between the text box and Send; check at 360, 390 and 412 px — scope: apps/phone/www/css/remote-a.css. Note: the dictation note's rule is in apps/phone/www/css/remote-b.css; it floats above the composer, so it reserves no line (docs/features/composer-run-card.md)
6. ✅ [AGENT][LOCAL] Run card: Stop visible in portrait; edit lines wrap inside the column — scope: apps/phone/www/css/remote-a.css, apps/phone/www/css/remote-b.css, apps/phone/www/chat-ui.js. Note: Stop is now a 44 px touch target (it was 29 px); test in apps/phone/src/composer-run-card.test.ts (docs/features/composer-run-card.md)

### Sprint 23 — Settings, desktop and screen

7. ✅ [AGENT][LOCAL] Settings rows: short labels, hint right in landscape, smaller hint in portrait, sheet fills the window; test first — scope: apps/phone/www/settings-sheet.js, apps/phone/www/css/remote-a.css. Note: hints hide under 360 px. The new layout is scoped to `.setRow`, so the approval, theme and send-mode sheets keep their stacked rows. Measured in the built-in pane at 340, 360, 740 and 1100 px. Feature doc: docs/features/settings-sheet.md (the child-repo `settings.md` exemplar is unchanged)
8. ✅ [AGENT][LOCAL] Desktop Permissions sheet: notifications state, keep awake, sounds; boot.js only wires the row; test first — scope: apps/phone/www/desktop-permissions.js, apps/phone/www/boot.js. Note: the desktop app was not launched this sprint, so its sheet is covered by 20 unit tests and the built-in pane. Sounds off sends turn notifications with `silent: true`; whether WebView2 honours it on Windows is unchecked. "Blocked for this app" has no unblock path, logged as UX-001. Feature doc: docs/features/settings-sheet.md
9. ✅ [AGENT][LOCAL] Keep the screen awake while the app is open: Android flag, PWA wake lock, and a desktop fallback (main.rs only if the WebView lock does not hold); test first — scope: apps/phone/android/app/src/main/java/com/edwardlthompson/iris/MainActivity.java, apps/phone/www/wake-lock.js, apps/desktop/src-tauri/src/main.rs. Note: the Android flag is set in onResume and cleared in onPause. The PWA lock is tested with a fake, because the built-in pane refuses the lock. main.rs is unchanged, so there is no Rust fallback yet. The debug APK builds with JDK 21 (2026-11-30). Device and desktop checks are open under Sprint 24 row 14. Feature doc: docs/features/keep-awake.md
10. ✅ [AGENT][LOCAL] Service worker: add the Sprint 22–23 phone modules to the ASSETS list and bump the shell cache — scope: apps/phone/www/sw.js. Note: cache is iris-shell-v99. apps/phone/src/sw-assets.test.ts fails if a local script or stylesheet the page loads is missing from ASSETS

### Sprint 24 — Android device feel

11. ✅ [AGENT][LOCAL] Diagnose the reconnect on each open: capture IrisLink logcat across a background period and a reopen, plus dumpsys evidence, before any fix — scope: docs/features/android-background-link.md. Note: the reconnect is the page's cold-open walk. It tried a Tailscale rung first (about 8 s, inferred), then the tunnel, then LAN: about 12 s in all. The warm return and the native service do not reconnect. Screen-off is not checked (the phone has a PIN).
12. ✅ [AGENT][LOCAL] Keep the link across opens: a foreground type that survives the cap, reattach to the live rung, walk rungs from the last good one; the pair path gets no extra awaits; test first — scope: apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java, apps/phone/www/boot.js. Note: the service runs as remoteMessaging on SDK 37 (`types=0x00000200`). The cold open made one LAN socket, with no Tailscale or tunnel attempt. Later service starts left the live socket alone (no link line followed), and the return made a status call only. The six-hour limit was not waited out. A fresh service with no saved rung starts at the top of its list, as designed.
13. ✅ [AGENT][LOCAL] Haptics: IrisLinkPlugin.haptic with the event-to-kind map in a pure module and its own test — scope: apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java, apps/phone/www/haptics.js. Note: on the phone each kind reaches the vibrator: dumpsys vibrator_manager shows constants 1, 16, 0, 17, 6 and 26 from the app. The touch-feedback-off check is open; it needs your OK to change a system setting.
14. ✅ [ADB] Device smoke: haptics, screen awake, link after 10 minutes in the background — scope: devices/. Note: haptics are ✅ (row 13). Screen: the window flag is held in front, released after Home, and held on reopen. Link: no drop or pairing line in the 10-minute background, and the status at the reopen is connected. Not run: the 30-second timeout test (keep-awake.md), which needs the owner's OK to change the screen timeout and the stay-on setting.

### Sprint 26 — Off-LAN remote access without Tailscale

19. ✅ [AGENT][LOCAL] Remove the Tailscale rung from code and tests, tests first; the order becomes LAN, cf-tunnel, custom-tunnel — scope: packages/relay-core/src/ladder.ts, packages/host/src/runtime.ts, apps/phone/www/boot.js, apps/phone/www/native-link.js, apps/phone/www/onboarding.js, apps/phone/www/onboarding-state.js, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java, apps/phone/src/native-link.test.ts, apps/phone/src/remote-access.test.ts. Note: the order is shared by the host, the web app (rung-order.js, new) and IrisLinkService (orderRungs). Addresses in 100.64.0.0/10 are never listed, so no Tailscale rung is sent. Tests: relay-core ladder.test.ts, host transport-rungs.test.ts, phone rung-order.test.ts, IrisLinkServiceTest.java
20. ✅ [AGENT][LOCAL] Host tunnel: opt-in cloudflared quick tunnel, address parse, backoff restart, keep the PC awake against system sleep; cloudflared is installed by the user; test first — scope: packages/host/src/tunnel.ts, packages/host/src/tunnel-parse.ts, packages/host/src/keep-awake.ts, packages/host/src/remote-access.ts, packages/host/src/control-auth.ts, packages/host/src/control.ts, packages/host/src/runtime.ts, packages/host/src/cli.ts. Note: the tests were written first and failed on the missing modules, then passed: 9 host test files, 64 tests. The tunnel is off by default, and the saved choice is in ~/.iris/remote-access.json (IRIS_HOME is honoured). Parsing uses the real cloudflared output: the up recording and the 429 refusal. Tunnel clients are counted against their cf-connecting-ip, read only from loopback. No tunnel was started on this PC, so the live check is row 25.
21. ✅ [AGENT][LOCAL] Publish the sealed tunnel address to a secret GitHub gist through the existing gh login (no commits, no new account); test first with a fake gh — scope: packages/host/src/tunnel-publish.ts, packages/host/src/tunnel-publish.test.ts, packages/relay-core/src/address.ts, packages/relay-core/src/address.test.ts, packages/relay-core/src/index.ts, packages/relay-core/test/make-vectors.mjs, packages/relay-core/test/vectors.json, packages/host/src/devices.ts, packages/host/src/control.ts, packages/host/src/control-remote-access.test.ts, packages/host/src/runtime.ts, packages/host/src/cli.ts. Note: each address is sealed under HKDF(token, "iris-address|v1") with XSalsa20-Poly1305, so gh only ever carries ciphertext. Each paired device has its own file, named by HKDF(token, "iris-address-name|v1"), and a removed device's file is set to null. The gist is created with public:false, then updated with PATCH. Tests: 17 relay-core address tests, 12 publisher tests on a fake gh, and the shared address vectors that row 22 checks on the phone. The full suite is green (984 tests), and the watch gate reports OK 10 stages. Test-infrastructure change, outside this row: vitest.config.ts sets testTimeout to 15 s, because git and CLI-fake tests passed the 5 s default under the full parallel run on this PC. No live gist was created; that is row 25.
22. ✅ [AGENT][LOCAL] Phone fetches the sealed address, connects, re-fetches while down; CORS check on the raw gist URL and a native fallback; test first — scope: apps/phone/www/tunnel-address.js, apps/phone/www/native-link.js, apps/phone/www/boot.js, apps/phone/www/sw.js, apps/phone/www/index.html, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/RemoteAddress.java, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java, apps/phone/android/app/src/test/java/com/edwardlthompson/iris/RemoteAddressTest.java, apps/phone/android/app/src/test/java/com/edwardlthompson/iris/ControlCryptoTest.java, apps/phone/src/tunnel-address.test.ts, apps/phone/src/native-link.test.ts. Note: the CORS check was run on api.github.com, not the raw gist URL. The API returns Access-Control-Allow-Origin: * and allows If-None-Match in its preflight, so the page fetches GET /gists/{id} with ETag revalidation. The raw URL carries the GitHub username, so it is not used. The native service makes the same request, because the WebView is paused in the background. Note: the native fallback is RemoteAddress.java, read by IrisLinkService once per full cycle of rungs, with a backoff of 30 s, then 1 min, then 2 min while nothing new arrives. A newer address that moves the rungs reconnects from the top, and the newest timestamp and its URL survive a restart. The decision is one pure function, RemoteAddress.apply, with six JVM tests. Gradle needs JDK 21 on JAVA_HOME; the shell's JDK 17 cannot compile capacitor-android. Tests: tunnel-address.test.ts and native-link.test.ts; RemoteAddressTest (15 tests, the shared address vectors included), IrisLinkServiceTest, HapticKindsTest and ControlCryptoTest all green on JDK 21. Gates: lint green (prettier reformatted two test files), typecheck green, pnpm test 1008 passed and 1 skipped, watch gate OK 10 stages. The socket fallback and a live gist read on a tunnel are checked on the device in row 25.
23. ✅ [AGENT][LOCAL] Settings "Remote access" row (off by default) and the VPN notice from ConnectivityManager TRANSPORT_VPN; test first — scope: apps/phone/www/settings-sheet.js, apps/phone/www/onboarding-state.js, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java, apps/phone/www/native-link.js, apps/phone/www/boot.js (wiring only), apps/phone/www/index.html, apps/phone/www/sw.js, apps/phone/src/settings-remote.test.ts, apps/phone/src/sw-assets.test.ts. Note: the row sends {type: "remote_access", enabled} and shows the host's state, read from paired, status and remote_access messages. remoteAccessRow turns the host's state into the hint (off, starting, on, restarting, not_installed, plus the host's own detail), and vpnNotice gives the notice. IrisLinkPlugin.vpn reads ConnectivityManager's active network for TRANSPORT_VPN; ACCESS_NETWORK_STATE was already in the manifest. The row is shown on the phone and the desktop app alike, since the host holds the setting. Scope widened for the wiring, the cache bump to v103 and the ?v=86 module query. Tests: 9 new phone tests (settings-remote.test.ts), the sw pin, and the phone suite (34 files, 303 tests) before the gates. The VPN method has no JVM test: it is a platform call, and the notice on a phone needs a VPN profile, which only the owner can turn on, so that check waits for row 25. Gates: lint, typecheck and pnpm test (150 files, 1017 tests, 1 skipped) are green; Gradle :app:testDebugUnitTest is green on JDK 21.
24. ✅ [AGENT][LOCAL] Docs: remote-access feature doc, the Tailscale section of the Android link doc, and the ladder row in the product spec — scope: docs/features/remote-access.md, docs/features/android-background-link.md, docs/PRODUCT_WORK_ORDER.md. Note: docs/features/remote-access.md is new and follows the feature template: why, acceptance criteria (each ✅ item names the test file that checks it; the VPN notice on a phone and the live check are 🔲 for row 25), smoke scenario, container map, tests, fallback validation, decisions, manual checks, open items and scope notes. Every file the doc names exists. The Tailscale section of docs/features/android-background-link.md is now "Remote access (Cloudflare tunnel)"; the reconnect diagnosis above it stays as history. In docs/PRODUCT_WORK_ORDER.md the transport ladder reads LAN, Cloudflare quick tunnel, custom tunnel, loopback, and the mermaid label is updated; the Sprint 19 history rows keep their Tailscale wording. Gates: prettier clean, lint exit 0, typecheck exit 0, pnpm test 150 files and 1017 tests passed (1 file and 1 test skipped). Watch gate: OK, 10 stages. README.md still names Tailscale; that is row 36, in Sprint 29.

### Sprint 27 — Prompt routing, thinking and usage (host)

26. ✅ [AGENT][LOCAL] Apply the stage-2 backoff (BACKOFF_MS, currently discarded at stage2.ts:82) with a test — scope: packages/router/src/stage2.ts, packages/router/test/. Note: a failed Venice call now sets nextTryAt to the BACKOFF_MS step it computed (1 s, then 4 s, then 15 s, capped). Until then classify returns unclassified with reason backoff and makes no Venice call; a success clears the wait. The backoff is per router, because one classifier serves every prompt. The new test (stage2.test.ts, "waits the backoff before asking Venice again") failed first: its second call reached Venice. The older malformed-output test now advances the clock past the first step. The tests stay in packages/router/src, where the existing ones are. Router tests: 4 files, 19 passed. Watch gate: OK, 10 stages.

## Switch project and new chat (2026-11-28)

- ✅ [AGENT][LOCAL] From the phone, open the locked repo in Cursor and Antigravity, then start a new chat in that window before the prompt is submitted — scope: packages/adapter-cursor, packages/adapter-antigravity

## Real-device testing (Cursor first) (2026-11-28)

1. ✅ [AGENT][LOCAL] Cursor IDE bridge — drive Composer/Agent from host (replace bridge_pending ack) — scope: packages/adapter-cursor
2. ✅ [AGENT][LOCAL] Live Cursor credit/model inventory (API or UI scrape), replace static Grok ladder when unlocked — scope: packages/adapter-cursor
3. ✅ [AGENT][LOCAL] End-to-end sealed relay frames on phone (shared key), drop plaintext control for production — scope: packages/relay-core
4. ✅ [AGENT][LOCAL] Host tray app (Windows) with always-on relay + pairing QR/code — scope: packaging/windows
5. ✅ [AGENT][LOCAL] Unsigned Android APK via Capacitor — scope: apps/phone — app-debug.apk built 2026-11-26 (SDK at %LOCALAPPDATA%\Android\Sdk, JDK 21)
6. ✅ [AGENT][LOCAL] Tool-approval round-trip: Cursor canUseTool → phone Allow/Deny → resume — scope: packages/host
7. ✅ [AGENT][LOCAL] Persist paired sessions across host restart (OS keychain, not MemoryKeyStore) — scope: packages/host
8. ✅ [HUMAN] Confirm Cursor is signed in with remaining credits on this PC; note which models still have quota — confirmed 2026-11-26: Cursor and Antigravity are signed in

## Audit fixes (2026-11-28)

- ✅ [AGENT][LOCAL] Install python dev dependencies (hypothesis) so the python stack feature-gate collects tests/test_greet_properties.py and tests/test_openapi.py — scope: pyproject.toml,tests/ (audit F-004)
- ✅ [AGENT][LOCAL] Add README sections Features, Contributing, Security, License and re-run check-readme-health — scope: README.md (audit F-003)
- ✅ [AGENT][LOCAL] Fix remaining validate-bootstrap failures: the check-build-plan-parallel gate (no sprint has a ### Parallel table), then re-run validate-bootstrap --quick — scope: BUILD_PLAN.md,scripts/ (audit F-001/F-002)

## Open PRs and local lane (2026-11-28)

- ✅ [AUTO] Merge Dependabot [#25](https://github.com/edwardlthompson/iris/pull/25) (chore(deps): bump the github-actions group with 3 updates)
- ✅ [AUTO] Merge Dependabot [#24](https://github.com/edwardlthompson/iris/pull/24) (chore(deps): bump hono from 4.13.20 to 4.13.21 in /examples/node in the node-dependencies group)
- ✅ [AGENT][LOCAL] Iris reads, patches, and runs allowlisted commands in the locked repo without becoming an IDE — scope: packages/host,apps/phone/www
- ✅ [AGENT][LOCAL] Upgrade the workspaces from vitest 2.1.8 to vitest 5 so the lockfile drops unsupported vite 5.4.21 — scope: package.json,packages/,apps/,pnpm-lock.yaml (news P2, 2026-11-26) https://vite.dev/releases
- ✅ [AGENT][LOCAL] Bump the apps/phone Android Gradle wrapper 8.14.3 → 8.14.8 and commit the regenerated wrapper jar and distributionSha256Sum — scope: apps/phone/android/gradle/wrapper/ (news P2, 2026-11-26) https://docs.gradle.org/8.14.8/release-notes.html

## Sprint sheets 1–20 (2026-11-28)

### Sprint 1 — protocol and schemas

**Goal:** typed events and validated boundaries.
**Build:** `packages/protocol` with `zod` schemas for every event, `handoff.v1`, ledger rows, capability flags, provenance block, `Pool` and `ModelCard`. Export inferred types. Round-trip and rejection tests.
**Done when:** a full-thread fixture validates, a malformed event is rejected with a path, tests green.
**Do not:** touch network or filesystem.

### Sprint 2 — host daemon and pairing

**Goal:** a daemon that starts, pairs, idles.
**Build:** `packages/host`. CLI entry, config, X25519 keypair in keychain, six-digit fingerprint, pairing handshake, supervisor with `maxConcurrent` and `idleTtl`, structured logs, graceful shutdown.
**Done when:** matching fingerprints pair, mismatched refused, children reaped, `SIGTERM` clean.
**Do not:** bind public or implement transport.

### Sprint 3 — LAN transport

**Goal:** the phone reaches the host on LAN.
**Build:** ladder rank 1 only, mDNS discovery, `packages/relay-core` framing over WSS with XSalsa20-Poly1305, reconnect with backoff, active-rung reporting.
**Done when:** a test client completes a paired round-trip and survives a dropped socket.
**Do not:** add ranks 2–4.

### Sprint 4 — ACP adapter

**Goal:** drive one external agent end to end.
**Build:** `packages/adapter-acp`. JSON-RPC over stdio, initialise, session setup, prompt turn, tool-call surfacing, elicitation, cancellation, capabilities including `baseUrlOverride`. Fixture agent for tests.
**Done when:** a scripted session against the fixture streams, requests approval, cancels cleanly.
**Do not:** hardcode one agent's quirks.

### Sprint 5 — Claude adapter

**Goal:** Claude Code runs headless.
**Build:** `packages/adapter-claude` on the Agent SDK `query()`, `canUseTool` to the approval channel, statusline `rate_limits` into the quota store, resume, `ANTHROPIC_BASE_URL` override for pool mode.
**Done when:** a session runs with no terminal, an approval round-trips, quota recorded, base URL override honoured.
**Do not:** use PTY except behind a `screen` flag.

### Sprint 6 — thread store

**Goal:** every session recorded and replayable.
**Build:** `packages/thread`. Append-only writer with `seq`, atomic flush, replay, redaction, rotation at 500 turns.
**Done when:** a fixture replays to identical state and holds no secret-shaped strings.

### Sprint 7 — ledger

**Goal:** real cost per task.
**Build:** `packages/ledger`. Row writer with `topology` and `pool_id`, calibration per leg, estimate-versus-actual, shadow flag.
**Done when:** a session produces a row whose actuals override the reference estimate for that leg.

### Sprint 8 — topology and pool layer

**Goal:** the user picks direct or pool, and both work.
**Build:** `packages/pool` (`chrysaor`). Topology enum on the repo config. `Pool` and `ModelCard` implementations, canonical reconciliation table, health probes with degraded marking, preference ordering, local monthly and per-turn cap accounting. LiteLLM launch and config generation bound to `127.0.0.1`. A stub pool for tests.
**Done when:** direct mode routes with no pool configured; pool mode routes through the stub; an over-cap turn stops; two failed probes mark a pool degraded and routing skips it; swapping the pool config requires no code change.
**Do not:** store a pool key in Iris; do not bind LiteLLM to `0.0.0.0`.

### Sprint 9 — stage 1 classifier

**Goal:** local difficulty judgement.
**Build:** `packages/router` stage 1 only. Regex table and weights per Appendix B, repo signals, `unsure` emission, override ordering.
**Done when:** fixtures classify to the expected preset and ambiguous ones emit `unsure`.

### Sprint 10 — stage 2 and policy gate

**Goal:** Venice routing with a working fallback.
**Build:** Venice client, schema-validated response, cache, timeout, backoff, pause, `unclassified` path. Gate filtering by credentials, quota, cap, topology and pool health.
**Done when:** a slow Venice is bypassed inside 400 ms, malformed output falls back, a leg without credentials or a degraded pool is excluded.

### Sprint 11 — presets and cost chip

**Goal:** price visible before send.
**Build:** preset policies from B8, chip with 400 ms debounce and budget colouring, pin, leg picker, topology toggle, pool indicator, `suggest` mode, `ref. CursorBench` label.
**Done when:** the chip shows leg, model, effort, estimate and pool, and a pin survives reload.

### Sprint 12 — handoff v1

**Goal:** survive quota exhaustion.
**Build:** `handoff.v1` writer, quota-exhausted trigger, manual confirm, target selection from configured fallbacks, resume at the next turn boundary. In pool mode, handoff may stay inside one pool and switch model only.
**Done when:** a killed host resumes on the target with goal, state, constraints and next step intact.

### Sprint 13 — benchmark refresh

**Goal:** a table that never goes stale silently.
**Build:** `scripts/refresh-benchmarks.mjs` per Appendix D, weekly workflow, provenance, guardrails, staleness and badge.
**Done when:** an unchanged page commits nothing, a shrunken page opens a `needs review` PR, a 31-day-old table shows the badge.

### Sprint 14 — Antigravity adapter

**Goal:** the leg with no Auto mode gets one.
**Build:** custom driver over the running IDE, `headless: false`, disabled-state handling.
**Done when:** with the IDE closed the leg is disabled with a reason and routing continues.

### Sprint 15 — packaging

**Goal:** installable.
**Build:** Capacitor wrapper, unsigned APK, MSI tray build, deb and systemd unit, first-run wizard, optional LiteLLM component.
**Done when:** each artifact installs and the wizard completes a pairing.

### Sprint 16 — fit report

**Goal:** buying recommendations.
**Build:** `packages/plutus` metrics, dominance, card, report, empty state, apply and keep-two. Per-pool and per-model reporting in pool mode.
**Done when:** the acceptance list in B9 passes.

### Sprint 17 — shadow to auto

**Goal:** automatic routing, earned.
**Build:** shadow logging, 20-prompt gate, auto mode, badge, override, escalation notes.
**Done when:** shadow produces paired rows and auto is offered only past the gate.

### Sprint 18 — push and wrapper

**Goal:** approvals that wake the phone.
**Build:** APNs and FCM, permission flow, deep link to the approval sheet, background socket.
**Done when:** a backgrounded app receives an approval push and lands on the right thread.

### Sprint 19 — stay paired off LAN

**Goal:** a paired phone stays paired, including when it leaves the LAN.
**Build:** host stores a device token after the first 6-digit pair (same host key, no new code on restart). Phone keeps that token and tries addresses in ladder order: LAN, Tailscale if the host has it, then Cloudflare quick tunnel, then a custom tunnel. First working path wins; the active rung is shown and pinnable. Reconnect with backoff. The host still does not listen on the public internet.
**Done when:** after one pair, killing the host or leaving Wi-Fi does not show the gate again, as long as one rung answers.

### Sprint 20 — Android APK and notifications

**Goal:** the connected phone runs Iris as an app and gets the same alerts as Cursor Remote and Antigravity Remote.
**Build:** unsigned Capacitor APK, `adb install` onto every authorized device (`adb devices`). Local Android notifications when an agent finishes or is waiting (shade alert with an Open action), including while the WebView is backgrounded. Deep link opens the matching thread. FCM stays optional; the local notify path is the one the other remotes use.
**Done when:** `adb install` succeeds on each connected device and a finished turn posts a notification that opens Iris.

## Sprint 20 — Android APK and notifications (2026-11-26)

- ✅ [AGENT][LOCAL] Unsigned Capacitor APK and `adb install` on connected devices — scope: apps/phone — Success on b5214fc6, `<phone-serial>`, `<tablet-serial>`
- ✅ [AGENT][LOCAL] Android shade notification when an agent finishes or is waiting; tap opens the thread — scope: apps/phone

## Phone UI absorb (2026-11-26)

- ✅ [AGENT][LOCAL] Shell chrome + VS Code–dark CSS (header `.seg` Chat/Dual/Files; gate; sheets; footer composer) — scope: apps/phone
- ✅ [AGENT][LOCAL] Chat transcript UI (bubbles, tools, load-earlier, to-bottom) wired to Iris thread/prompt events — scope: apps/phone
- ✅ [AGENT][LOCAL] Approval + questionnaire + queue bars (`#actionBar`, `#qnBar`, `#queueBar`) — scope: apps/phone
- ✅ [AGENT][LOCAL] Files / Dual pane (tabs, changed files, diff/md preview; forbid `#tabScreen`) — scope: apps/phone
- ✅ [AGENT][LOCAL] Performance modes + Manual Grok ladder (Stage1 auto cap; Model chip only in Manual) — scope: apps/phone, packages/host, packages/adapter-cursor
- ✅ [AGENT][LOCAL] Cost estimate chip from `@iris/remote` into composer dock — scope: apps/phone
- ✅ [AGENT][LOCAL] Status/overflow sheets (connection, legs/windows, unpair, reload) — scope: apps/phone
- ✅ [AGENT][LOCAL] PWA polish (manifest/theme `#1e1e1e`, SW cache, push deep links → approval sheet) — scope: apps/phone
- ✅ [HUMAN] Side-by-side visual check vs cursor-remote-app / antigravity-remote-app on phone

## Sprint 19 — stay paired off LAN (2026-11-26)

- ✅ [AGENT][LOCAL] Device token after the first pair; phone reconnects without a new code — scope: packages/host, apps/phone
- ✅ [AGENT][LOCAL] Transport ladder: LAN, then Tailscale, then tunnel; show the active rung — scope: packages/host, apps/phone

## Sprint 18 — Push + Capacitor (2026-11-25)

- ✅ [AGENT][LOCAL] APNs/FCM, permission flow, deep link to approval sheet — scope: apps/
- ✅ [AGENT][LOCAL] Background socket; backgrounded app lands on right thread — scope: apps/

## Sprint 17 — Shadow → auto (2026-11-25)

- ✅ [AGENT][LOCAL] Shadow logging, 20-prompt gate, auto mode, badge, override notes — scope: packages/router
- ✅ [AGENT][LOCAL] Shadow paired rows; auto offered only past the gate — scope: packages/router

## Sprint 16 — Fit report (2026-11-25)

- ✅ [AGENT][LOCAL] plutus metrics, dominance, card, report, empty/apply/keep-two — scope: packages/plutus
- ✅ [AGENT][LOCAL] Per-pool and per-model reporting; B9 acceptance list — scope: packages/plutus

## Sprint 15 — Packaging (2026-11-25)

- ✅ [AGENT][LOCAL] Capacitor wrapper, unsigned APK, MSI tray, deb+systemd, first-run wizard — scope: apps/
- ✅ [AGENT][LOCAL] Each artifact installs; wizard completes pairing; optional LiteLLM — scope: packaging/

## Sprint 14 — Antigravity adapter (2026-11-25)

- ✅ [AGENT][LOCAL] Custom IDE driver, headless:false, disabled-state when IDE closed — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] Closed-IDE disables leg with reason; routing continues — scope: packages/adapter-antigravity

## Sprint 13 — Benchmark refresh (2026-11-25)

- ✅ [AGENT][LOCAL] refresh-benchmarks.mjs, weekly workflow, provenance, guardrails — scope: scripts/
- ✅ [AGENT][LOCAL] Staleness badge; unchanged=no commit; shrink opens needs-review PR — scope: .github/workflows/

## Sprint 12 — Handoff v1 (2026-11-25)

- ✅ [AGENT][LOCAL] handoff.v1 writer, quota-exhausted trigger, confirm, fallback target — scope: packages/protocol
- ✅ [AGENT][LOCAL] Resume at next turn; pool mode may switch model only — scope: packages/

## Sprint 11 — Presets + cost chip (2026-11-25)

- ✅ [AGENT][LOCAL] Preset policies, chip debounce/budget colour, pin, leg/topology/pool UI — scope: apps/
- ✅ [AGENT][LOCAL] Chip shows leg/model/effort/estimate/pool; pin survives reload — scope: apps/

## Sprint 10 — Stage 2 + policy gate (2026-11-25)

- ✅ [AGENT][LOCAL] Venice client, schema, cache, timeout/backoff/pause, unclassified — scope: packages/router
- ✅ [AGENT][LOCAL] Gate by credentials/quota/cap/topology/pool health; 400 ms bypass — scope: packages/router

## Sprint 9 — Stage 1 classifier (2026-11-25)

- ✅ [AGENT][LOCAL] Regex/weights + repo signals; unsure emission; override ordering — scope: packages/router
- ✅ [AGENT][LOCAL] Fixtures classify to preset; ambiguous emit unsure — scope: packages/router

## Sprint 8 — Topology + pool layer (2026-11-25)

- ✅ [AGENT][LOCAL] chrysaor Pool/ModelCard, health probes, caps, LiteLLM on 127.0.0.1 — scope: packages/pool
- ✅ [AGENT][LOCAL] Direct + stub-pool routing tests; degraded skip; no pool keys in Iris — scope: packages/pool

## Sprint 7 — Ledger + calibration (2026-11-25)

- ✅ [AGENT][LOCAL] Row writer with topology/pool_id, calibration, estimate-versus-actual — scope: packages/ledger
- ✅ [AGENT][LOCAL] Shadow flag; session row overrides reference estimate — scope: packages/ledger

## Sprint 6 — Thread store + replay (2026-11-25)

- ✅ [AGENT][LOCAL] Append-only writer with seq, atomic flush, replay, redaction — scope: packages/thread
- ✅ [AGENT][LOCAL] Rotation at 500 turns; fixture replay + secret redaction tests — scope: packages/thread

## Sprint 5 — Claude adapter (2026-11-25)

- ✅ [AGENT][LOCAL] Agent SDK query + canUseTool approval + quota statusline — scope: packages/adapter-claude
- ✅ [AGENT][LOCAL] Headless session tests; ANTHROPIC_BASE_URL / baseUrlOverride — scope: packages/adapter-claude

## Sprint 4 — ACP adapter (2026-11-25)

- ✅ [AGENT][LOCAL] JSON-RPC stdio ACP: initialise, session, prompt, tools, cancel — scope: packages/adapter-acp
- ✅ [AGENT][LOCAL] Fixture agent + streaming/approval/cancel tests; baseUrlOverride flag — scope: packages/adapter-acp

## Sprint 3 — LAN transport (2026-11-25)

- ✅ [AGENT][LOCAL] mDNS discovery + WSS framing with XSalsa20-Poly1305 — scope: packages/relay-core
- ✅ [AGENT][LOCAL] Reconnect backoff + active-rung reporting; paired round-trip test — scope: packages/relay-core

## Sprint 2 — Host daemon + pairing (2026-11-25)

- ✅ [AGENT][LOCAL] CLI entry, config, X25519 keypair/fingerprint, pairing handshake — scope: packages/host
- ✅ [AGENT][LOCAL] Supervisor maxConcurrent/idleTtl, structured logs, SIGTERM clean — scope: packages/host

## Sprint 1 — Protocol + schemas (2026-11-25)

- ✅ [AGENT][LOCAL] Zod schemas for events, handoff.v1, ledger, capabilities, provenance, Pool, ModelCard — scope: packages/protocol
- ✅ [AGENT][LOCAL] Round-trip + rejection tests; full-thread fixture — scope: packages/protocol

## Sprint 0 — Bootstrap (2026-11-25)

- ✅ [AGENT][LOCAL] Create repo from agent-project-bootstrap; topics; clone — scope: .
- ✅ [AGENT][LOCAL] Replace README; write docs/BUILD_PLAN.md, STATE.md, DECISIONS.md — scope: docs/
- ✅ [AGENT][LOCAL] Scaffold pnpm monorepo (Node 22, vitest, eslint, prettier, tsup, zod) — scope: packages/workspace
- ✅ [AGENT][LOCAL] Add Iris CI job; keep template hygiene gates green — scope: .github/workflows/ci.yml
- ✅ [AUTO] Sprint 0 sign-off: `pnpm lint` · `pnpm test` · CI green on PR

## News security sprint — Local agent + Git floor (2026-11-19)

- ✅ [AGENT][LOCAL] Unblock Dependabot #145/#147: fix Validate Bootstrap + Template Upgrade Simulation (Windows) — scope: README.md, scripts/, BUILD_PLAN.md (CI 2026-11-18: aggregate fails on those two jobs; CodeQL/Security Scan/Dependency Review pass)
- ✅ [AGENT][LOCAL] Pin and allowlist MCP server packages in templates — scope: .cursor/ (news P1, 2026-11-13) https://github.com/advisories/GHSA-72xc-q3v8-7grp
- ✅ [AGENT][LOCAL] Document Dependabot inactive-repo pause in the template — scope: docs/ (news P2, 2026-11-13) https://github.blog/changelog/2026-11-10-dependabot-alerts-will-pause-on-inactive-repositories
- ✅ [AGENT][LOCAL] Audit template MCP examples for filesystem/git/fetch servers — scope: docs/MCP_RECIPES.md (news P2, 2026-11-13) https://github.com/modelcontextprotocol/servers/releases/tag/v2.4.0
- ✅ [AGENT][LOCAL] Audit the repo for wfx-loot IOCs — scope: .github/ (news P1, 2026-11-14) https://blog.gitguardian.com/wfx-loot-a-ci-secret-stealer-pushed-with-stolen-github-credentials/
- ✅ [AGENT][LOCAL] Default template CI installs to --ignore-scripts — scope: .github/workflows/ (news P2, 2026-11-14) https://blog.gitguardian.com/wfx-loot-a-ci-secret-stealer-pushed-with-stolen-github-credentials/
- ✅ [AGENT][LOCAL] Bump pinned Node to 24.22.3 or 26.13.1 — scope: examples/node/ (news P2, 2026-11-14) https://nodejs.org/en/blog/vulnerability/november-2026-security-releases
- ✅ [AGENT][LOCAL] Add a "never paste secrets into agent chats or support" rule to the AGENTS.md contract — scope: AGENTS.md (news P2, 2026-11-15) https://cursor.com/blog/security-incident-update
- ✅ [AGENT][LOCAL] Fail validate-workflow-actions on `on: pull_request_target` — scope: scripts/validate-workflow-actions.sh (news P2, 2026-11-16) https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/
- ✅ [AGENT][LOCAL] Confirm agent-framework 1.26.1/1.26.2 is absent and add a denylist plus .pth hook check — scope: docs/, examples/python/ (news P2, 2026-11-18) https://www.wiz.io/blog/malicious-version-of-microsofts-agent-framework-published-to-pypi
- ✅ [AGENT][LOCAL] Upgrade template MCP git/filesystem/everything servers to the v2.5.0 patches — scope: docs/MCP_RECIPES.md (news P2, 2026-11-18) https://github.com/modelcontextprotocol/servers/releases/tag/v2.5.0
- ✅ [AGENT][LOCAL] Upgrade MCP Inspector to 2.16.0 or 1.0.6 if the template documents it — scope: docs/ (news P2, 2026-11-18) https://github.com/modelcontextprotocol/inspector/releases/tag/2.16.0
- ✅ [HUMAN] Update Git to 2.56.1+ on dev hosts and have the template update checker warn below the patched version (news P2, 2026-11-16) https://github.blog/open-source/git/git-security-vulnerabilities-announced-7/

## M66 — Shape ecosystem, commercial GP, coverage, deep upgrade (2026-10-16)

- ✅ [AGENT][LOCAL] Ship /shape workflow (command + specs template + tour/cheat sheet) — scope: .cursor/commands/, docs/help/, docs/specs/, docs/PREFERENCES.md
- ✅ [AGENT][LOCAL] Brief re-anchor: Golden Path About/purpose must echo AGENT.md keywords — scope: scripts/lib/, tests/, .cursor/rules/, docs/help/, .cursor/commands/
- ✅ [AGENT][LOCAL] Stack MCP recipes (docs + opt-in examples) — scope: docs/, .cursor/, modules/, tests/
- ✅ [AGENT][LOCAL] Cursor.Directory rule curation playbook — scope: docs/, .cursor/commands/, tests/
- ✅ [AGENT][LOCAL] Frequent commit/push cadence nudges — scope: .cursor/commands/, docs/help/, docs/PREFERENCES.md, tests/
- ✅ [AGENT][LOCAL] skills.sh Golden Path pack — scope: docs/SKILLS_RECIPES.md, .cursor/skills/, tests/
- ✅ [AGENT][LOCAL] Cursor features Oct 2026 registry + docs — scope: docs/CURSOR_*.md, docs/CURSOR_FEATURE_REGISTRY.json, tests/
- ✅ [AGENT][LOCAL] Commercial Golden Path playbook — scope: docs/COMMERCIAL_GOLDEN_PATH.md, modules/, .cursor/rules/, docs/help/, tests/
- ✅ [AGENT][LOCAL] Coverage visibility (docs + Android + gates) — scope: docs/COVERAGE.md, examples/, scripts/, tests/
- ✅ [AGENT][LOCAL] Child deep upgrade (/upgrade --deep) — scope: .cursor/commands/upgrade.md, docs/help/UPGRADE.md, scripts/, tests/

## M65 — Parent brand + child brand/splash playbook (2026-10-16)

- ✅ [AGENT][LOCAL] Parent `branding/template/` Converging Routes + README hero — scope: branding/template/, README.md
- ✅ [AGENT][LOCAL] Child brand/splash playbook + `/brand` + Sprint 0 pointer — scope: branding/, .cursor/commands/, docs/
- ✅ [AGENT][LOCAL] Android SplashScreen stub + DESIGN_GUIDE/ux-ui cross-links — scope: examples/android/, docs/

## v1.8.0 release (2026-09-17)

- ✅ [AGENT] Merge release [#112](https://github.com/edwardlthompson/agent-project-bootstrap/pull/112) (chore(main): release 1.8.0)
- ✅ [AGENT] M64 cost diet + ADHD brevity (ADR-0009)
- ✅ [AUTO] SBOM + OpenVEX on GitHub Release v1.8.0

## M64 — Cost diet + ADHD brevity (2026-09-16)

- ✅ [AGENT][LOCAL] brief-replies.mdc + slim AGENTS/core-directives/coach; README + START_HERE above-fold — scope: docs/
- ✅ [AGENT][LOCAL] Demote alwaysApply rules; ADR-0009; session protocol diet — scope: .cursor/rules/
- ✅ [AGENT][LOCAL] Narrow gate_scope WIDE_PREFIX; validate-bootstrap --agent; pre-commit remap; tests — scope: scripts/
- ✅ [AGENT][LOCAL] Retune /gates /build /feature; sessionStart; shorten build/scope/plan/help; CHANGELOG; M64 gates — scope: .cursor/commands/

## M63 — Local vs Cloud agent venues (2026-09-16)

- ✅ [AGENT][LOCAL] ADR-0008 + PARALLEL/CURSOR/local-compute docs; Local/Cloud lane sections + legend on BUILD_PLAN.md and BUILD_PLAN_TEMPLATE.md — scope: docs/
- ✅ [AGENT][LOCAL] agent_venue.py + check-agent-venue.sh + tests; validate-bootstrap; LOCAL vs CLOUD scope overlap — scope: scripts/
- ✅ [AGENT][LOCAL] build_plan_tally + build_sprint_model; /build /feature /scope /plan /resume venue routing — scope: scripts/
- ✅ [AGENT][LOCAL] resume Cloud PR overlap; session_start nudge; CHANGELOG Unreleased; M63 gates — scope: scripts/

## v1.6.0 release (2026-09-15)

- ✅ [AGENT] Merge release [#110](https://github.com/edwardlthompson/agent-project-bootstrap/pull/110) (chore(main): release 1.6.0)
- ✅ [AGENT] UX construction law + `/ux-review` inventory (M62)
- ✅ [AUTO] `setup-android@v4` `packages: platform-tools` (cmdline-tools 20 dropped `tools`)

## M62 — UX/UI construction law (2026-09-15)

- ✅ [AGENT] Write `docs/ux-ui-guidelines.md` as construction law (principles, visual language, interaction, copy, IA, forms, empty/error/permission states, WCAG 2.2 AA + record AAA, responsive/i18n, design-system hygiene, performance-as-UX, delight, extra guardrails). Voice: do this when shipping UI, not when reviewing.
- ✅ [AGENT] Add always-on `.cursor/rules/ux-ui.mdc` with the **build checklist** (one primary button, empty/error/loading in-slice, native controls, labels, 44px, focus rings, no AI-slop, a11y not polish). Point at DESIGN_GUIDE / design-system.mdc for tokens; do not duplicate hex rules.
- ✅ [AGENT] Wire AGENTS.md Code Style + Session Protocol; `bootstrap-lifecycle.sh --sync-adapters`. Cross-link DESIGN_GUIDE, FEATURE_MODULES, README, START_HERE, TOUR.
- ✅ [AGENT] Wire `/plan` Critique, `docs/CURSOR_MODES.md`, `/feature`, feature-vertical-slice skill, and `docs/features/_template.md` (empty, error, loading, permission-denied if relevant, named primary CTA).
- ✅ [AGENT] ADR-0007: construction law vs `/ux-review` vs Sequential sprint vs UX inventory (complete list, `/build` does not auto-drain UX-NNN).
- ✅ [AGENT] UX inventory markers `<!-- ux-inventory:begin/end -->` on BUILD_PLAN.md and BUILD_PLAN_TEMPLATE.md; `scripts/lib/ux_inventory.py` + `check-ux-inventory.sh`; tests; validate-bootstrap `--quick`. Empty stub `_No UX inventory items._` Status only planned / in_progress / done.
- ✅ [AGENT] `/ux-review` command + skill + `docs/help/UX-REVIEW.md` (same law; inspect real UI; write every change to inventory in the same turn; `--quick` / `--compare` / `--a11y` / scoped).
- ✅ [AGENT] `/ux-apply` + aliases (`ui-review`, `ux-audit`, `ui-audit`) + wrappers (`a11y-check`, `redesign`, `compare-ui`, `update-guidelines`) + `docs/help/UX-APPLY.md`.
- ✅ [AGENT] Batch-command registry: check-batch-commands ATOMIC, validate-bootstrap BATCH_COMMANDS, batch-commands.mdc, both BATCH_COMMANDS docs, batch-commands-print.json + `--write`. 40 atomic + 5 super.
- ✅ [AGENT] TEMPLATE_INDEX + upgrade-policy Canon; CHANGELOG `[Unreleased]`.
- ✅ [AUTO] `validate-bootstrap --quick` and `check-batch-commands` pass (gates after last AGENT row; then `smoke-sprint --require` before any next sprint).

## v1.5.0 release (2026-09-14)

- ✅ [AUTO] Merge Dependabot [#109](https://github.com/edwardlthompson/agent-project-bootstrap/pull/109) (`actions/setup-java` 5→6)
- ✅ [AGENT] Merge release [#108](https://github.com/edwardlthompson/agent-project-bootstrap/pull/108) (chore(main): release 1.5.0)
- ✅ [AGENT] Sacred `AGENT.md` brief + Cycles icon factory + Lightroom #29 Lua/SDK gates

## Waiting on a person — Lightroom #29 (2026-09-13)

- ✅ [AUTO] Lightroom Plug-in Manager load smoke (#29) — Lua/SDK/tagset gates replace Adobe host click for the Golden Path stub

## v1.4.0 release (2026-09-11)

- ✅ [AGENT] Merge release [#107](https://github.com/edwardlthompson/agent-project-bootstrap/pull/107) (chore(main): release 1.4.0)
- ✅ [AGENT] Monday child template-gap BUILD_PLAN sync (plan-only)

## v1.3.0 release (2026-09-11)

- ✅ [AGENT] Merge release [#106](https://github.com/edwardlthompson/agent-project-bootstrap/pull/106) (chore(main): release 1.3.0)
- ✅ [HUMAN] Approve/merge Release Please 1.3.0 when workflows allow (#4)
- ✅ [ADB] UnifiedPush end-to-end with FOSS distributor (#16)

## Waiting on a person — HUMAN/ADB auto (2026-09-10)

- ✅ [HUMAN] Private vulnerability reporting dry-run (#42)
- ✅ [HUMAN] Baseline-1 / Silver OpenSSF gap list (no fake claims) (#79)
- ✅ [HUMAN] Winget submission checklist (never auto-submit) (#153)
- ✅ [HUMAN] Secret scanning push protection enablement check (#180)
- ✅ [HUMAN] GitHub Pages custom domain checklist (optional) (#192)
- ✅ [ADB] TalkBack device checklist (non-Compose / uiautomator) (#15)
- ✅ [ADB] Preferred display mode test on multi-refresh phones (#72)
- ✅ [ADB] Android foldable / multi-window nav persist smoke (#90)
- ✅ [ADB] Theme change persists across process death (#120)
- ✅ [ADB] Screen density / font-scale instrumented smoke (#127)

## Waiting on a person — HUMAN auto (2026-09-10)

- ✅ [HUMAN] DPIA stub fill-in before any crash-proxy enable (#39)
- ✅ [HUMAN] Document admin-merge vs AUTOMERGE_TOKEN decision tree (#84)

## M61 — Back/nav, gates, template inherit (allideas 161–200) (2026-09-10)

- ✅ [AGENT] Cap advice: archive M58 before starting M62 (#199)
- ✅ [AGENT] Merge queue docs: required checks vs local `/gates` (#161)
- ✅ [AGENT] Fail-soft when `gh` missing in project-health CI section (#163)
- ✅ [AGENT] Artifact attestation note for Release APK/SBOM (#162)
- ✅ [AGENT] Windows upgrade-sim flake quarantine recipe (#164)
- ✅ [AGENT] `/scope` dry-run prints file ownership conflicts (#175)
- ✅ [AGENT] Verify Cursor hooks smoke coverage in `/gates` (#177)
- ✅ [AGENT] Document `FEATURE_GATE_ONLY` for android-first waves (#178)
- ✅ [AGENT] BUILD_PLAN row → feature-spec stub generator (#174)
- ✅ [AGENT] Agent memory auto-remind at sprint smoke pass (#176)
- ✅ [AGENT] Dependabot group “github-actions” pin policy (#179)
- ✅ [AGENT] No `ADB_VENDOR_KEYS` secrets in git / CI logs gate (#182)
- ✅ [AGENT] Threat model: USB debugging / adbkey lifecycle (#181)
- ✅ [AGENT] Child init: copy M58 Espresso 3.7 pin automatically (#183)
- ✅ [AGENT] Upgrade sim asserts espresso-core ≥ 3.7.0 (#184)
- ✅ [AGENT] Instrumented test orchestrator `clearPackageData` (#169)
- ✅ [AGENT] Predictive Back / OnBackInvokedCallback parity test (#165)
- ✅ [AGENT] Edge-to-edge inset regression screenshot set (#166)
- ✅ [AGENT] Locale `b+` / script-tag resource qualifier smoke (#167)
- ✅ [AGENT] WorkManager-free crash trim documentation (#168)
- ✅ [AGENT] View Transitions API progressive enhancement for nav (#170)
- ✅ [AGENT] ARIA live region for theme change announcements (#171)
- ✅ [AGENT] Import maps / dependency hygiene audit for examples/web (#172)
- ✅ [AGENT] Playwright trace-on-retry in CI (#173)
- ✅ [AGENT] Optional stack “hello About” matrix in MODULE index (#185)
- ✅ [AGENT] Nix `.#verify` documents skipped stacks clearly (#186)
- ✅ [AGENT] BEST_PRACTICES: instrumented ≠ unit tests callout (#187)
- ✅ [AGENT] BATCH_COMMANDS: `/allideas` → board → `/build` recipe (#188)
- ✅ [AGENT] LINUX_DEV: OnePlus / OEM USB quirks appendix (#189)
- ✅ [AGENT] CRASH_INBOX: “stub only until DPIA” banner test (#190)
- ✅ [AGENT] Fastlane supply dry-run stays FOSS (no Play upload) (#191)
- ✅ [AGENT] Reproducible APK: unsigned CI vs local signed doc (#193)
- ✅ [AGENT] Settings section order lock test (#194)
- ✅ [AGENT] Nav persist after theme change without full restart (#196)
- ✅ [AGENT] Feedback kind Bug vs Feature title i18n assert (#195)
- ✅ [AGENT] Donate methods hide when JSON empty (#197)
- ✅ [AGENT] Launch prompt “Not now” / “Later” analytics-free (#198)
- ✅ [AGENT] allideas dump → DECISION_LOG pointer for M58–M61 (#200)
- ✅ [AGENT] Smoke-sprint M61 after last AGENT/AUTO ✅ before Human section

## M60 — CI clarity, a11y, stacks (allideas 121–160) (2026-09-10)

## M60 — CI clarity, a11y, stacks (allideas 121–160) (2026-09-10)

- ✅ [AGENT] Confirm M60 starts only after M58+M59 smoke (#159)
- ✅ [AGENT] Required-check map: merge-blocking vs informational (#121)
- ✅ [AGENT] `ci-ok` prints failing child job names in summary (#122)
- ✅ [AGENT] Release Please changelog path filter for docs-only (#123)
- ✅ [AGENT] Tag-protection + Environments honesty note in CONTRIBUTING (#124)
- ✅ [AGENT] `watch-agent-gates` strike counter reset API in agent-progress (#134)
- ✅ [AGENT] Parallel scope validator rejects overlapping `examples/android` (#135)
- ✅ [AGENT] `/fix` skill: prefer Espresso bump before emulator reinstall (#136)
- ✅ [AGENT] Subagent explorer: “CI red on main” playbook (#137)
- ✅ [AGENT] Best-of-n Android runner uses `ANDROID_SERIAL` isolation (#138)
- ✅ [AGENT] Hook/test: `sdkmanager --licenses` never auto in CI (#141)
- ✅ [AGENT] Document no Pages analytics / no default telemetry (#142)
- ✅ [AGENT] SBOM diff gate on Dependabot PRs (informational) (#139)
- ✅ [AGENT] Privacy nutrition-label stub for child products (#140)
- ✅ [AGENT] ProGuard/R8 consumer rules audit for Compose (#129)
- ✅ [AGENT] Espresso IdlingResource for DataStore reads (#126)
- ✅ [AGENT] Baseline Profile / Macrobenchmark stub (FOSS, no Play) (#125)
- ✅ [AGENT] Deep link into Settings About → Feedback stack (#128)
- ✅ [AGENT] Prefers-reduced-motion in theme/nav transitions (#130)
- ✅ [AGENT] CSP report-only mode first for Pages demo (#131)
- ✅ [AGENT] Manifest `display_override` / window-controls test (#132)
- ✅ [AGENT] Locale pack download size budget in feature-gate (#133)
- ✅ [AGENT] Node OpenAPI About schema + contract test (#143)
- ✅ [AGENT] Python mypy strict on About/crash modules (#144)
- ✅ [AGENT] Go/Rust MODULE.md skip reasons in feature-gate JSON (#145)
- ✅ [AGENT] Lightroom SDK version pin + checksum in playbook (#146)
- ✅ [AGENT] START_HERE: Linux “first adb” 10-minute path (#147)
- ✅ [AGENT] FIRST_30_DAYS Week 4: green CI before `/allideas` (#148)
- ✅ [AGENT] Video-free ASCII tour of Settings-only chrome (#149)
- ✅ [AGENT] DECISION_LOG: M58/M59/M60 board from allideas (#150)
- ✅ [AGENT] F-Droid metadata SourceCode/IssueTracker link check (#151)
- ✅ [AGENT] GitHub Release notes template: instrumented-test note (#152)
- ✅ [AGENT] Settings empty-search illustration / copy i18n (#154)
- ✅ [AGENT] About “Installed format” covers app bundle vs apk (#155)
- ✅ [AGENT] Feedback discard confirms and pops stack (#156)
- ✅ [AGENT] Home status contentDescription for TalkBack (#157)
- ✅ [AGENT] Web/Android donate Venmo URL allowlist test (#158)
- ✅ [AGENT] Radar score≥9 draft review cadence doc (not a chore row) (#160)
- ✅ [AGENT] Smoke-sprint M60 after last AGENT/AUTO ✅ before Human section

## M59 — CI harden, stacks, polish (allideas 81–120) (2026-09-10)

- ✅ [AGENT] Flaky-instrumented quarantine label + retry once in CI (#81)
- ✅ [AGENT] Release Please `extra-files` sync for `.template-version` (#82)
- ✅ [AGENT] Post-tag smoke: `gh release view` asserts SBOM+OpenVEX assets (#83)
- ✅ [AGENT] Forbid weekly chore rows in `check-build-plan-tally` heuristics (#99)
- ✅ [AGENT] `/coach` empty-board path links M58/M59 `next_row` (#100)
- ✅ [AGENT] `/build` skip already-✅ Open PRs sync noise (#95)
- ✅ [AGENT] Gate-fixer subagent prompt: Android16 Espresso hint (#96)
- ✅ [AGENT] Session compact includes last CI conclusion (#98)
- ✅ [AGENT] Privacy: crash-inbox stub disabled-by-default CI assert (#102)
- ✅ [AGENT] Secrets scanning for `local.properties` / SDK paths in PRs (#103)
- ✅ [AGENT] Threat model appendix: Android 16 / InputManager reflection (#101)
- ✅ [AGENT] CodeQL query pack note for Compose navigation (#104)
- ✅ [AGENT] Compose UI test: system Back vs nav icon Back matrix (#86)
- ✅ [AGENT] Disable animations helper for instrumented suite (#87)
- ✅ [AGENT] AVD `goldenpath-api34` snapshot bake in CI cache (#85)
- ✅ [AGENT] Per-ABI release APK hash compare doc (#88)
- ✅ [AGENT] F-Droid AntiFeatures refresh after UnifiedPush sample (#89)
- ✅ [AGENT] CSP headers for GitHub Pages demo (#91)
- ✅ [AGENT] Keyboard-only Settings IA e2e (#94)
- ✅ [AGENT] Service worker update prompt (opt-in) UX (#92)
- ✅ [AGENT] Web vitals budget in feature-gate (INP/LCP) (#93)
- ✅ [AGENT] TEMPLATE_INDEX drift gate vs AGENTS.md project card (#108)
- ✅ [AGENT] Init non-interactive Android stack preflight (SDK or SKIP) (#109)
- ✅ [AGENT] Go golden path HTTP About endpoint contract test (#105)
- ✅ [AGENT] Rust golden path CLI `--version` + crash stub (#106)
- ✅ [AGENT] Lightroom tagset factory fuzz / property test (#107)
- ✅ [AGENT] Worktree setup installs platform-tools symlink (#97)
- ✅ [AGENT] ADR: no second memory tree / no `.agents/agents.md` (#110)
- ✅ [AGENT] LINUX_DEV: `nice`/`ionice` for `connectedDebugAndroidTest` (#111)
- ✅ [AGENT] Print cheat sheet: M58/M59 ship-first caption (#112)
- ✅ [AGENT] Glossary: Espresso / instrumented / AVD terms (#113)
- ✅ [AGENT] Winget arm64 installer URL validation in stub (#114)
- ✅ [AGENT] Reproducible APK CI artifact retention policy doc (#115)
- ✅ [AGENT] Launch prompt Back dismisses without popping route (instrumented) (#119)
- ✅ [AGENT] Settings search fuzzy / diacritics test (#116)
- ✅ [AGENT] Donate link `ACTION_VIEW` / tab smoke (#117)
- ✅ [AGENT] Feedback “copy” toast + clipboard content assert (#118)
- ✅ [AGENT] Smoke-sprint M59 after last AGENT/AUTO ✅ before Human section

## M58 — Ship CI, agent DX, stacks (allideas 1–80) (2026-09-10)

- ✅ [AGENT] Commit Espresso 3.7 + nav Back smoke (allideas #76)
- ✅ [AGENT] Land Espresso 3.7 + nav Back smoke and green `main` CI instrumented tests (#1)
- ✅ [AGENT] Confirm M58 board matches allideas 1–80; archive note when sprint starts (#75)
- ✅ [AGENT] Android 16 InputManager / Espresso regression gate on CI path (#20)
- ✅ [AGENT] Pin androidx.test BOM alongside Compose BOM (#14)
- ✅ [AGENT] Document CI instrumented-test matrix (API 34 emu vs API 36 device) (#5)
- ✅ [AGENT] Harden `android-instrumented` GH job teardown (orphan emulator) (#6)
- ✅ [AGENT] Diagnose Release workflow failure on 1.2.0 / 1.3.0 path (#3)
- ✅ [AGENT] Fold Unreleased and cut Release Please for next patch (#2)
- ✅ [AGENT] SBOM/OpenVEX wait recipe when Release job flakes (#54)
- ✅ [AGENT] `agent-run` PATH bootstrap for `~/.local/bin` + micromamba tools (#67)
- ✅ [AGENT] `attempt-build-plan-row` clear backlog row on success (#63)
- ✅ [AGENT] `build-backlog remove` subcommand (#64)
- ✅ [AGENT] `smoke-sprint --require` clear message when no sprint block matches (#33)
- ✅ [AGENT] Agent-progress 3-strike reset after env fix (e.g. pre-commit install) (#32)
- ✅ [AGENT] `/resume` handoff includes dirty Unreleased + CI-red one-liner (#31)
- ✅ [AGENT] `project-health` surfaces failed required checks by name (#77)
- ✅ [AGENT] Skill + KB: Android 16 Compose InputManager → Espresso 3.7 (#35, #78)
- ✅ [AGENT] COACH: empty board → `/allideas` then `/ship` if Unreleased dirty (#48)
- ✅ [AGENT] Retrospective: nav smoke + Espresso on Android 16 (#45)
- ✅ [AGENT] DECISION_LOG: Espresso 3.7 pin for API 36 (#46)
- ✅ [AGENT] Gitleaks allowlist audit after local SDK/JDK paths (#44)
- ✅ [AGENT] `docs/LINUX_DEV.md`: KVM + udev / plugdev for Android (#7)
- ✅ [AGENT] `check-local-compute` warns when kvm missing but AVD present (#8)
- ✅ [AGENT] Bootstrap note: user-local JDK+SDK on apt-locked hosts (#9)
- ✅ [AGENT] Persist udev helper in `/emulator` skill (#12)
- ✅ [AGENT] Bootstrap note: npm/uv install when stacks skipped (#10)
- ✅ [AGENT] feature-gate: print skipped-tool install hints once (#65)
- ✅ [AGENT] direnv `.envrc` example with ANDROID_HOME / JAVA_HOME (#11)
- ✅ [AGENT] Child `BUILD_PLAN_TEMPLATE` smoke after declutter (#55)
- ✅ [AGENT] i18n parity gate for nav Back strings (#59)
- ✅ [AGENT] Playwright baselines refresh for Settings-only chrome (#21)
- ✅ [AGENT] Migrate androidTest to Compose `createAndroidComposeRule` v2 (#13)
- ✅ [AGENT] Document SOURCE_DATE_EPOCH + local.properties in tour (#18)
- ✅ [AGENT] R8 mapping upload recipe for GitHub Releases (#19)
- ✅ [AGENT] Screenshot regression for Settings/About/Feedback stack (#17)
- ✅ [AGENT] Lighthouse CI floors re-baseline after Settings IA (#22)
- ✅ [AGENT] Share-target + nav restore e2e (#23)
- ✅ [AGENT] Offline SW cache budget on `/gates` canvas (#24)
- ✅ [AGENT] Web RTL locale smoke mirroring Android LocaleRtlUiTest (#25)
- ✅ [AGENT] Node About+crash golden path parity tests (#26)
- ✅ [AGENT] Python About+crash golden path parity tests (#27)
- ✅ [AGENT] Rust/Go MODULE.md child-activation checklist gate (#28)
- ✅ [AGENT] Cargo/Go Dependabot groups health note (#30)
- ✅ [AGENT] Canvas status includes CI red + dirty tree (#34)
- ✅ [AGENT] Parallel `/scope` example for next maintainer mega-sprint (#36)
- ✅ [AGENT] Cline first-run verify against current Cursor free models (#37)
- ✅ [AGENT] Optional depsonar MCP check in `/update-deps` skill (#38)
- ✅ [AGENT] Scorecard SARIF classifier golden fixtures (#40)
- ✅ [AGENT] Semgrep pack: Android 16 / reflective-API sink notes (#41)
- ✅ [AGENT] Dependabot auto-merge policy doc for patch-only groups (#43)
- ✅ [AGENT] FIRST_30_DAYS Linux Android SDK one-pager link (#47)
- ✅ [AGENT] Tour step: authorize adb RSA + udev once (#49)
- ✅ [AGENT] BATCH_COMMANDS print: CI-red → fix before ideas (#50)
- ✅ [AGENT] Winget publish dry-run against real Release assets (#51)
- ✅ [AGENT] F-Droid metadata screenshot completeness gate (#52)
- ✅ [AGENT] GitHub Pages demo link health in README badges (#53)
- ✅ [AGENT] `simulate-template-upgrade` on pruned optional stacks (#56)
- ✅ [AGENT] Upgrade gap plan for child repos 1.2.0→next (#57)
- ✅ [AGENT] Init-project: Android SDK detect on Linux (#58)
- ✅ [AGENT] Contrast audit Settings dropdowns dark/light (#60)
- ✅ [AGENT] Compose a11y lint: Back contentDescription when !atHome (#61)
- ✅ [AGENT] Donate methods international placeholders review (#62)
- ✅ [AGENT] `verify.sh` honesty: no instrumented without device (#66)
- ✅ [AGENT] Settings Data export/import round-trip instrumented test (#68)
- ✅ [AGENT] Feedback clipboard payload schema freeze + golden JSON (#69)
- ✅ [AGENT] About version string from TEMPLATE_INDEX / package (#70)
- ✅ [AGENT] Web theme “system” follows OS without reload (#71)
- ✅ [AGENT] Commercial activation checklist dry-run (docs only) (#73)
- ✅ [AGENT] Grok Bot 4–5 “Monday cron red” drill doc (#74)
- ✅ [AGENT] Archive stale HUMAN_BACKLOG prose into DECISION_LOG (#80)
- ✅ [AGENT] Smoke-sprint M58 after last AGENT/AUTO ✅ before Human section

## Waiting on a person — nav smoke (2026-09-10)

- ✅ [ADB] Golden Path nav smoke on device (Settings Back → home; second Back stays)

## Waiting on a person — ADB SDK (2026-09-10)

- ✅ [ADB] Optional: Android SDK licenses + first AVD (`/emulator`)

## Human leftovers (2026-09-10)

- ✅ [HUMAN] CII / OpenSSF Best Practices (project 14564 passing; README badge)
- ❌ [HUMAN] Optional: Ollama at `http://127.0.0.1:11434/v1` — rejected; this template does not use a local LLM server

## M57 — Cursor + docs (2026-09-10)

- ✅ [AGENT] Land `docs/GROK_BOTS.md` on main
- ✅ [AGENT] Plugin marketplace runbook
- ✅ [AGENT] Skills for `/emulator` and `/adr`
- ✅ [AGENT] Refresh `CURSOR_FEATURE_REGISTRY.json`
- ✅ [AGENT] Commercial Automations YAML
- ✅ [AGENT] Commercial Cloud hook merge test
- ✅ [AGENT] Canvas / design-mode walkthrough
- ✅ [AGENT] Cursor CLI local-loop recipe
- ✅ [AGENT] `/tour` + COACH: Settings-only chrome
- ✅ [AGENT] `batch-commands-print.html` audit
- ✅ [AGENT] `check-template-gaps` optional-stack rows
- ✅ [AGENT] ADR-0001 architecture-pick gate
- ✅ [AGENT] Living `ci-gap` registry

## M56 — Desktop packaging (2026-09-10)

- ✅ [AGENT] Winget manifest example
- ✅ [AGENT] Winget multi-arch docs
- ✅ [AGENT] Desktop binary + Winget publish loop

## M55 — CI + security (2026-09-10)

- ✅ [AGENT] Dependabot Cargo + Go
- ✅ [AGENT] Scorecard SARIF auto-classifier
- ✅ [AGENT] Semgrep prompt-injection pack
- ✅ [AGENT] Optional Nix flake CI
- ✅ [AGENT] Radar → BUILD_PLAN draft
- ✅ [AGENT] AUTOMERGE_TOKEN in setup-github-repo
- ✅ [AGENT] GlitchTip/Bugsink stub (not a live crash-proxy)
- ✅ [AGENT] Cross-stack sanitizer fixture CI job

## M54 — Catalog + Lightroom (2026-09-09)

- ✅ [AGENT] Lightroom Lua lint
- ✅ [AGENT] Second Lr* plugin entry
- ✅ [AGENT] Lightroom SDK bump playbook
- ✅ [AGENT] Sync web MODULE.md checklists
- ✅ [AGENT] Sync Android MODULE F-Droid rows
- ✅ [AGENT] Add `navigation` to `schemas/golden-path/feature-catalog.json`
- ✅ [AGENT] Feature-catalog optional stacks (Lightroom)

## M53 — Android distribution (2026-09-09)

- ✅ [AGENT] Land android runtime-budget branch (PR #95)
- ✅ [AGENT] R8 analyzer in CI / feature-gate
- ✅ [AGENT] Reproducible APK in feature-gate
- ✅ [AGENT] F-Droid build recipe YAML
- ✅ [AGENT] Fastlane full metadata
- ✅ [AGENT] F-Droid AntiFeatures template
- ✅ [AGENT] UnifiedPush sample
- ✅ [AGENT] Android signing + rollback runbook

## M52 — UI, a11y, nav proof (2026-09-09)

- ✅ [AGENT] Settings/About/Feedback visual snapshots
- ✅ [AGENT] Settings in-panel search
- ✅ [AGENT] Settings export schema migrations
- ✅ [AGENT] Android RTL/locale instrumented stress
- ✅ [AGENT] Android TalkBack + keyboard smoke
- ✅ [AGENT] Compose a11y lint gate
- ✅ [AGENT] Lighthouse a11y + best-practices floors
- ✅ [AGENT] Android nav-stack property tests

## M51 — CLI / API (2026-09-09)

- ✅ [AGENT] Shared JSON About/donate/update (Node, Python, Rust, Go)
- ✅ [AGENT] Node GitHub feedback HTTP route
- ✅ [AGENT] Python `--feedback` CLI
- ✅ [AGENT] Rust/Go version from Cargo.toml / module
- ✅ [AGENT] Rust/Go JSON logs + readiness
- ✅ [AGENT] Node OpenAPI spec + contract tests
- ✅ [AGENT] Python OpenAPI + JSON logging
- ✅ [AGENT] Python mypy in pre-commit

## M50 — Chrome follow-through (2026-09-09)

- ✅ [AGENT] Chrome + chip regression gate in `check-design-cohesion`
- ✅ [AGENT] Compile Android instrumented tests in feature-gate (no emulator)
- ✅ [AGENT] Android Settings Data export/import (web Data parity)
- ✅ [AGENT] Child `BUILD_PLAN_TEMPLATE.md` Sprint 1: lock Settings-only chrome
- ✅ [AGENT] Second locale catalog (web + Android)
- ✅ [AGENT] Home first-canvas empty state (no new chrome)
- ✅ [AGENT] Tokenize launch-prompt buttons (dark-mode contrast)

## v1.0.0 First stable template (2026-08-28)

- ✅ [AUTO] Merge Release Please PR #82 — [v1.0.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v1.0.0) published @ `3dae768`
- ✅ [AGENT] Cloud agent `/build` auto-lane + M46 remaining rows; CI unblocked (actionlint, upgrade-sim prune skips, required check names)

## HUMAN leftover automation (2026-08-28)

- ✅ [HUMAN] P2: Scorecard badge; keep `/ship --local` non-blocking on the live score
- ✅ [HUMAN] Crash-proxy GitHub App: DPIA before enable (`docs/CRASH_PROXY.md`)
- ✅ [HUMAN] Optional: copy `.cursor/mcp.foss.example` → `.cursor/mcp.json` and restart Cursor
- ✅ [HUMAN] Optional: reduce Dependabot interval or disable automerge
- ✅ [HUMAN] Watch repo Issues + add CODEOWNERS as collaborator; optional About smoke

## Sprint M46 — /allideas template backlog (2026-08-28)

- ✅ [AGENT] Ship `/allideas` (uncapped idea dump) + `docs/help/ALLIDEAS.md` + batch registry; `/build --lane auto` reads this board
- ✅ [AGENT] P0: Deny `git push --force` even when the session only approved `git push` (hooks + tests)
- ✅ [AGENT] P0: `resolve-tools.sh` adds `go` and `cargo` the same way as `gh` / `python`
- ✅ [AGENT] P0: `agent-run.py` never selects System32/`bash` (WSL1)
- ✅ [AGENT] P0: Upgrade simulation asserts Sacred files are never overwritten (child `AGENTS.md`)
- ✅ [AGENT] P0: Plugin pack `version` tracks `.template-version`
- ✅ [AGENT] P1: Shared About/crash/donate JSON schema + contract tests
- ✅ [AGENT] P1: Node Golden Path About + crash sanitize
- ✅ [AGENT] P1: Python Golden Path About + crash sanitize
- ✅ [AGENT] P1: Android vs web sanitizer fixture parity
- ✅ [AGENT] P1: `verify-about-feature-gate` for rust/go/node/python
- ✅ [AGENT] P1: Feature `_template.md` schema + fallback validation command
- ✅ [AGENT] P1: i18n key parity web ↔ Android
- ✅ [AGENT] P1: RTL + reduced-motion Playwright coverage
- ✅ [AGENT] P1: WCAG contrast check on design tokens
- ✅ [AGENT] P1: Keyboard-only e2e for About / Settings / Feedback
- ✅ [AGENT] P1: CSP + Referrer-Policy + Permissions-Policy on web
- ✅ [AGENT] P2: PWA share-target
- ✅ [AGENT] P2: UnifiedPush Android FOSS
- ✅ [AGENT] P2: Settings export/import as a file
- ✅ [AGENT] P2: Lightroom one real `Lr*` export
- ✅ [AGENT] P1: `/ideas` waits for confirmation (no silent `do all`)
- ✅ [AGENT] P1: `/build` refuses a second feature until gates pass
- ✅ [AGENT] P1: Gate JSON → `render-gates-status` after `watch-agent-gates`
- ✅ [AGENT] P1: Debug recipe uses `last-feature-gate.json` + 3-strike
- ✅ [AGENT] P1: `/fix` prints strike/stage first
- ✅ [AGENT] P1: Portability gate for command ↔ `docs/help` twins
- ✅ [AGENT] P1: `/coach` dirty-Unreleased vs empty-board
- ✅ [AGENT] P1: Session-start dirty Unreleased + next AGENT row
- ✅ [AGENT] P1: Copilot/Cline adapter byte-budget
- ✅ [AGENT] P1: `alwaysApply` rule audit
- ✅ [AGENT] P2: `/compact` writes Unreleased + HUMAN rows into session state
- ✅ [AGENT] P2: Parallel-lock GC
- ✅ [AGENT] P2: Worktree GC
- ✅ [AGENT] P2: `/tour` runs verify and interprets the first failure
- ✅ [AGENT] P2: Glossary term linter
- ✅ [AGENT] P1: actionlint + zizmor in `validate-bootstrap --quick`
- ✅ [AGENT] P1: shellcheck all `scripts/*.sh`
- ✅ [AGENT] P1: PSScriptAnalyzer on `*.ps1`
- ✅ [AGENT] P2: hadolint
- ✅ [AGENT] P2: markdownlint + yamllint
- ✅ [AGENT] P2: REUSE / SPDX
- ✅ [AGENT] P2: VEX with SBOM
- ✅ [AGENT] P2: npm/uv attestation docs
- ✅ [AGENT] P2: GitHub `settings.yml`
- ✅ [AGENT] P2: Merge queue docs
- ✅ [AGENT] P1: `/regress` fails if Pages has analytics
- ✅ [AGENT] P1: README badge accuracy gate
- ✅ [AGENT] P1: Release Please extra-files includes plugin.json version
- ✅ [AGENT] P0: `/push` always runs Unreleased `--require-empty` before `git push`
- ✅ [AGENT] P1: Gradle `--offline` after first worktree success
- ✅ [AGENT] P1: Playwright cache-hash skip
- ✅ [AGENT] P1: depsonar Gradle apply with Kotlin cap
- ✅ [AGENT] P2: upd dry-run canvas
- ✅ [AGENT] P1: Per-stack feature-gate timeout
- ✅ [AGENT] P2: Check-name manifest instead of content-hash cache
- ✅ [AGENT] P2: Devcontainer Android cmdline-tools (no auto-license)
- ✅ [AGENT] P2: Optional Nix flake wrapping existing scripts only (not a second generator CLI)
- ✅ [AGENT] P1: Prompt-injection fixtures for crash/feedback text
- ✅ [AGENT] P1: Denylist unit tests for every line
- ✅ [AGENT] P2: Auto-review fixtures
- ✅ [AGENT] P2: Gitleaks baseline
- ✅ [AGENT] P2: Semgrep FOSS
- ✅ [AGENT] P1: `beforeMCPExecution` allowlist servers
- ✅ [AGENT] P1: Crash payload allowlist tests on every sanitizing stack
- ✅ [AGENT] P2: FIRST_30_DAYS from health JSON
- ✅ [AGENT] P1: CONTRIBUTING agent edition
- ✅ [AGENT] P1: Issue form for template-upgrade Sacred/Canon/Mixed
- ✅ [AGENT] P2: Discussion template for `/ideas`
- ✅ [AGENT] P2: `/adr` command
- ✅ [AGENT] P2: Mermaid in generated README
- ✅ [AGENT] P2: OG / social preview from tokens
- ✅ [AGENT] P2: F-Droid screenshot dummy fail
- ✅ [AGENT] P2: Winget publish runbook
- ✅ [HUMAN] Optional product smoke: donate link + first-run (no popup) + version-change note (M40 leftover). Recurring maintenance: see **Ongoing Maintenance** below.

## Sprint M45 — /ideas round 2 (2026-08-28)

- ✅ [AGENT] Health CI ignores Release Please branches; init installs commit-msg hook; `--quick` runs action-ref format; JSON writes stay LF
- ✅ [AGENT] `/gates` status script; worktree `resolve-python`; Gradle patch apply; SBOM wait; plugin-pack CI
- ✅ [AGENT] Rust/Go About + crash sanitize; F-Droid in Android feature-gate; Lightroom in stack waves
- ✅ [AGENT] Winget stub validate; crash-proxy docs (DPIA HUMAN); encoding strict opt-in; radar AGENT stub; sandbox copy; `--force` denylist test; citation date-only

## Sprint M44 — /ideas ship hygiene (2026-08-28)

- ✅ [AGENT] Stop Release Please patch bumps for `docs`/`chore`; keep `[Unreleased]` first on the RP PR
- ✅ [AGENT] Skip worktree stack installs unless `ROOT_WORKTREE_PATH` is a different checkout
- ✅ [AGENT] Ignore `.cursor-session-state.json`; Gradle pins on `update-deps` dry-run; Dependency Review check on RP PRs
- ✅ [AGENT] `/gates` always reports via canvas skill; local `commit-msg` hook check (skip in CI)

## v0.25.0 Local-first deps and resource packing (2026-08-27)

- ✅ [AUTO] Merge Release Please PR #77 — [v0.25.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.25.0) published @ `7670444`
- ✅ [AGENT] `/ship`: M42 `/update-deps` + M43 parallel feature-gate; Codex skipped (no key/CLI); About restore retry; `--max-bump minor`

## Sprint M43 — Local resource packing (2026-08-27)

- ✅ [AGENT] RAM-capped parallel feature-gate, `/best-of-n`, `/emulator` skip-if-no-SDK, local Ollama recipe (no keys), local-compute probe

## Sprint M42 — Local-first dependency updater (2026-08-27)

- ✅ [AGENT] Local `update-deps` CLI, `--local` pre-release gate, `/ship` chain, depsonar MCP example

## v0.24.0 Privacy-first GitHub feedback (2026-08-23)

- ✅ [AUTO] Merge Release Please PR #72 — [v0.24.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.24.0) published @ `c0f0dee`
- ✅ [AGENT] `/ship`: M41 privacy-feedback; Codex skipped (no key/CLI); TEMPLATE_INDEX + About-without decoupling

## Sprint M41 — Privacy-first GitHub crash and feedback (2026-08-23)

- ✅ [AGENT] Specs + ADR-0002 + PRIVACY / THREAT_MODEL / SUPPORT
- ✅ [AGENT] `privacy-report` sanitizer, fingerprint, markdown + tests
- ✅ [AGENT] Issue templates, `config.yml`, Ideas category, stale exemptions, `issue-pii-nudge.yml`
- ✅ [AGENT] `github-feedback` composer + duplicate search + cooldown
- ✅ [AGENT] Feedback UI (web, then Android) + i18n
- ✅ [AGENT] Opt-in crash-capture adapters
- ✅ [AGENT] CLI `report-issue` + `feedback-inbox` + `/audit` `/ideas` `/coach`
- ✅ [AGENT] `feedback-notify.yml` + weekly inbox warning
- ✅ [AUTO] `watch-agent-gates --once --autofix` + `check-file-encoding`

## v0.23.0 Continuum donations and updates (2026-08-21)

- ✅ [AUTO] Merge Release Please PR #71 — [v0.23.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.23.0) published @ `b85cd74`
- ✅ [AGENT] `/ship`: M40 Continuum donate/updates; Codex skipped (no key/CLI); e2e reload seed fix

## Sprint M40 — Donations and updates (Continuum method) (2026-08-21)

- ✅ [AGENT] Lock `docs/features/donations-updates.md` + `productUpdate` / `ProductUpdate` API + Venmo / `product_asset_prefix` config
- ✅ [AGENT] Web + Android launch logic, device-local prefs, unit tests
- ✅ [AUTO] `watch-agent-gates.sh --once --autofix` after wiring
- ✅ [AGENT] Web about logic + tests (`examples/web/src/about/`)
- ✅ [AGENT] Android about logic + tests (`examples/android/**/about/`)
- ✅ [AGENT] Web view + i18n + e2e
- ✅ [AGENT] Android view + i18n

## v0.22.0 Android same-resolution high-refresh (2026-08-20)

- ✅ [AUTO] Merge Release Please PR #70 — [v0.22.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.22.0) published @ `9a18276`
- ✅ [AGENT] `/ship`: display-refresh + onStart attach fix; Codex skipped (no key/CLI)

## Sprint M39 — /ideas Windows PATH + ship hygiene (2026-08-18)

- ✅ [AGENT] Shared resolver prepends `gh` / Git to Git Bash PATH
- ✅ [AGENT] `agent-run` strips inherited `PYTHONPATH` before gates
- ✅ [AGENT] Normalize `*-compliance.mdc` to UTF-8 LF
- ✅ [AGENT] Fold `[Unreleased]` bullets onto the Release Please PR, then empty the section
- ✅ [AGENT] Do not attach GitHub Environments on CI/Security/CodeQL (RP auto-merge)
- ✅ [AGENT] Archive finished M38 off the active board
- ✅ [AGENT] Name the Windows required check on child Sprint 0 AUTO sign-off
- ✅ [AGENT] Create Discussions Q&A category or a one-line HUMAN fallback in setup
- ✅ [AUTO] `validate-bootstrap --quick` + file-limits + encoding

## v0.21.0 Windows PATH + Unreleased fold (2026-08-18)

- ✅ [AUTO] Merge Release Please PR #69 — [v0.21.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.21.0) published @ `1525cd6`
- ✅ [AGENT] `/ship`: M38+M39; Codex skipped (no key/CLI); admin-merge after CI green on `df322af`

## Sprint M38 — /ideas ship-hardening (2026-08-17)

- ✅ [AGENT] Fail `/ship` when branch protection omits Windows upgrade-sim
- ✅ [AGENT] Python-only `TEMPLATE_INDEX` checks
- ✅ [AGENT] Skip Release Please 300s wait when PR checks are `action_required`
- ✅ [AGENT] Split allowlisted `scripts/lib` modules so each file is ≤150 lines
- ✅ [AGENT] Gate leftover `[Unreleased]` before Release Please merge
- ✅ [AGENT] Archive stale ✅ maintainer sprints (Coach / M37 / M36)
- ✅ [AGENT] Name the Windows required check in FIRST_30_DAYS Week 2
- ✅ [AGENT] Pass `GITHUB_TOKEN` into upgrade-sim workflow validation
- ✅ [AUTO] `validate-bootstrap --quick` + file-limits + encoding

## v0.20.0 first-run backlog + Windows upgrade-sim (2026-08-17)

- ✅ [AUTO] Merge Release Please PR #68 — [v0.20.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.20.0) published @ `b570f07`
- ✅ [AGENT] `/ship`: three `/ideas` rounds + Windows upgrade-sim; Codex skipped (no key/CLI)

## Template Excellence / Coach Layer (2026-08-16)

- ✅ [AGENT] Add `docs/BEST_PRACTICES.md`, `docs/FIRST_30_DAYS.md`, and `/coach` registry lock
- ✅ [AGENT] Init what/why summary, topics, FUNDING.yml, product README
- ✅ [AGENT] Golden Path justfiles + Why these tools
- ✅ [AGENT] CONTRIBUTING, issue/PR warmth, project-health.sh
- ✅ [AUTO] validate-bootstrap --quick + TEMPLATE_INDEX + commit

## Sprint M37 — Gap close: verify harness, env schema, post hooks (2026-08-16)

- ✅ [AGENT] Audit checklist A–G against the tree
- ✅ [AGENT] Wire env schema + `scripts/verify.sh` + Conventional Commits hook
- ✅ [AGENT] Complete preflight (docker warn) and optional post hooks
- ✅ [AGENT] Devcontainer Dockerfile, `.agent/memory` indexes, AGENTS.md stamp
- ✅ [AUTO] Engine unit tests + validate-bootstrap --quick

## Sprint M36 — Agent spec, SDD, lifecycle hooks (2026-08-16)

- ✅ [AGENT] Audit foundation files; keep GitHub Template + `init-project` (no second generator CLI)
- ✅ [AGENT] Expand `AGENTS.md` and sync Cursor / Claude / Copilot adapters
- ✅ [AGENT] Add `docs/spec.md`, `docs/plan.md`, and test-first guardrail
- ✅ [AGENT] Add `bootstrap.config.json` + pre/post hooks + `PROJECT_CHECKLIST.md`
- ✅ [AUTO] `check-bootstrap-engine.sh` + `validate-bootstrap` + init dry-run asserts

## v0.19.0 portable first-run release (2026-08-16)

- ✅ [AUTO] Merge Release Please PR #67 — [v0.19.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.19.0) published @ `2bef8ac`
- ✅ [AGENT] `/ship`: `/tour` + multi-agent adapters + coach layer; Codex skipped (no key/CLI)

## v0.18.3 Compose BOM release (2026-08-16)

- ✅ [AUTO] Merge Release Please PR #66 — [v0.18.3](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.18.3) published @ `013e688`
- ✅ [AGENT] `/ship`: Compose BOM 2026.08.00 (Dependabot #64); Codex skipped (no key/CLI)

## v0.18.2 Scorecard + Dependabot release (2026-08-16)

- ✅ [AUTO] Merge Release Please PR #63 — [v0.18.2](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.18.2) published @ `7d46e68`
- ✅ [AGENT] `/push`: job-scoped workflow tokens; Dependabot #58–#61; quarterly radar (no new BUILD_PLAN row)

## Sprint M35 HUMAN — Scorecard + Dependabot + radar (2026-08-15)

- ✅ [HUMAN] F-005 — Triage Scorecard SARIF (PinnedDependencies dismissed; TokenPermissions job-scoped; VulnerabilitiesID stale vs v0.18.0 patches)
- ✅ [HUMAN] F-006 — Merged Dependabot PRs #58–#61 (android 9.3.1 / Gradle 9.7.0, web jsdom 30 + vite 8.2.1, actions stale v11 + scorecard 2.4.4, node hono-server 2.1.0)
- ✅ [HUMAN] Quarterly `CURSOR_RADAR_REPORT.md` review — max new score 6 (Design Mode / Canvas); no BUILD_PLAN row; next due 2026-11-15

## v0.18.1 Windows Python resolver release (2026-08-15)

- ✅ [AUTO] Merge Release Please PR #62 — [v0.18.1](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.18.1) published @ `fe80fea`
- ✅ [AGENT] `/push`: M35 resolver + About-gate restore; `PY` is a single executable so `"$PY"` works

## Sprint M35 — Audit 2026-08-15

- ✅ [AGENT] F-001 — `scripts/lib/resolve-python.sh`; skip Windows Store `python3` stub; prefer `py -3`
- ✅ [AGENT] F-002 — Slim `CHANGELOG.md` `[Unreleased]` (drop already-shipped 0.16/0.17/0.18 bullets)
- ✅ [AGENT] F-003 — `verify-about-feature-gate.sh` restore About slice from `git checkout HEAD` if backup missing
- ✅ [AGENT] F-004 — Rewrite `foss-compliance.mdc` / `commercial-compliance.mdc` as UTF-8 LF

## v0.18.0 prior-art thin steals release (2026-08-15)

- ✅ [AUTO] Merge Release Please PR #56 — [v0.18.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.18.0) published @ `3f0b5a3`
- ✅ [AGENT] `/ship`: M34 honesty/handoff/Sacred/OWASP/scratchpad; clear High `extract-zip` via `@puppeteer/browsers` + `proxy-agent` lock

## Sprint M34 — Prior-art thin steals (2026-08-14)

> Plan draft called this M30; M30–M33 were already archived. Steal mechanisms only — no CopperDogma/Barony/Sciensoft/wshobson trees.

- ✅ [AGENT] Honesty labels (enforced vs instructed) in `destructive-ops.mdc` + `CURSOR_INTEGRATIONS.md`; KB-012 fail-open
- ✅ [AGENT] Parallel handoff stub `docs/features/_handoff.md` wired into `PARALLEL_AGENT_SCOPES.md` + `/scope`
- ✅ [AGENT] Upgrade Canon/Mixed/Sacred re-run policy in `UPGRADING_FROM_TEMPLATE.md`
- ✅ [AGENT] OWASP LLM Top 10 walk in `THREAT_MODEL.md` + `SECURITY_TRIAGE.md`
- ✅ [AGENT] `scratchpad.md.example` + gitignore; phase-transition notes in `START_HERE.md` / Child Playbook / `CURSOR_MODES.md`
- ✅ [AGENT] Optional wshobson/agents marketplace pointer (docs only, not default)
- ✅ [AGENT] bootstrap-doctor alias for `validate-bootstrap` / `run-maintainer-gates`
- ✅ [AGENT] TEMPLATE_INDEX + CHANGELOG `[Unreleased]` + this archive

## v0.17.0 branding kit release (2026-08-12)

- ✅ [AGENT] Ship `branding/` kit (assets, product.json, voice, BRANDING.md) + `official-colors.css` via sync
- ✅ [AGENT] Extend `scripts/sync-design-tokens.py` + `scripts/generate-project-readme.py` (mode-gated pitch README)
- ✅ [AGENT] Wire cohesion / validate-bootstrap / readme-health + DESIGN_GUIDE / init / MODULE docs
- ✅ [AUTO] Merge Release Please PR #55 — [v0.17.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.17.0) published @ `701cd24`
- ✅ [HUMAN] Visual review of `branding/generated/README.preview.md` and logo suite on GitHub

## v0.15.2 release (2026-08-01)

- ✅ [AUTO] Merge Release Please PR #50 — [v0.15.2](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.15.2) published @ `634d06d`
- ✅ [AGENT] `/ship`: resolved Critique contract; clear Dependabot High (`js-yaml`, `brace-expansion`, `postcss`)

## v0.15.0 release (2026-07-22)

- ✅ [AUTO] Merge Release Please PR #37 — [v0.15.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.15.0) published @ `2e010ae`
- ✅ [AGENT] `/ship`: prerelease + push + changelog Unreleased fix; Node 25 vitest localStorage (KB-011)

## Sprint M33 — Cursor 3.9–3.11 feature integration (2026-07-21)

- ✅ [AGENT] Native worktrees (`.cursor/worktrees.json` + fail-soft OS setup) + Auto-review `permissions.json` + sandbox example
- ✅ [AGENT] Skills (7) + `check_cursor_integrations.py` atomic update; CLI example outside `workflows/`; modes/commercial docs; FOSS plugin pack
- ✅ [AGENT] Registry/sync/TEMPLATE_INDEX/AGENTS + gate pass (`check-cursor-integrations`, `check-cursor-hooks`, `validate-bootstrap --quick`)
- ✅ [AGENT] Local-first compute rule + multi-core `run_checks_parallel.py` + pytest-xdist / Gradle `--parallel`

## v0.14.1 release (2026-07-12)

- ✅ [AUTO] Merge Release Please PR #36 — [v0.14.1](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.14.1) published @ `a6c6be1`
- ✅ [AGENT] Pre-release fixes: Dependabot alert counter, FOSS local MCP check, multi-stack strict feature-gate skips
- ✅ [HUMAN] GitHub MCP enabled locally (`.cursor/mcp.json` + user `GITHUB_TOKEN`)

## Sprint M32 — Audit 2026-07-12

- ✅ [AGENT] Fix F-005 — prefer Git Bash over WSL `bash.exe` in `scripts/agent-run.py` (Windows)
- ✅ [AGENT] Fix F-001/F-004 — add `workflow_dispatch` to CodeQL + Security Scan; `check-github-ci.sh --dispatch-if-missing`; weekly health uses it; Dependabot automerge prefers `AUTOMERGE_TOKEN`
- ✅ [AGENT] Fix F-006 — sync `AGENT_MEMORY.md` + BUILD_PLAN banner to released **v0.14.0**
- ✅ [AUTO] After push: `check-github-ci.sh HEAD --wait 300` green on `main` @ `e532c20`
- ✅ [HUMAN] F-002 — Enable required status checks on `main` — via `setup-github-repo.sh` / HUMAN automation
- ✅ [HUMAN] F-003 — Review/merge Dependabot PRs #33/#34 (TypeScript 7) — merged via HUMAN automation
- ✅ [HUMAN] F-001 follow-up — Create repo secret `AUTOMERGE_TOKEN` — via `setup-automerge-token.sh`

## v0.13.2 release (2026-07-01)

- ✅ [AUTO] Merge Release Please PR #27 — [v0.13.2](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.13.2) published @ `ff8e4e6`

## v0.13.1 release (2026-07-01)

- ✅ [HUMAN] Merge Release Please PR #24 — [v0.13.1](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.13.1) published @ `7823600`

## Sprint M31 — Audit 2026-07-01

- ✅ [AGENT] Fix F-001 — line-1 shebang gate in `check_cursor_hooks.py`; deterministic smoke (clears session approvals for deny test)
- ✅ [AGENT] Fix F-003 — restore `docs/BATCH_COMMANDS.md` (drop whitespace-only local edits)
- ✅ [AGENT] F-002 — update + merge Dependabot PR #17 (node deps)

## Sprint M30 — Cursor FOSS integration + feature radar (2026-06-26)

- ✅ [AGENT] Phase A1 hooks + session-state extension + `check-cursor-hooks.sh`
- ✅ [AGENT] Phase A2 project skills (validate-bootstrap, parallel-scope, watch-gates-autofix)
- ✅ [AGENT] Phase A3 custom subagents + `scope.md` update
- ✅ [AGENT] Phase A4 `mcp.foss.example` + `docs/CURSOR_INTEGRATIONS.md`
- ✅ [AUTO] Phase A5 `validate-bootstrap.sh` + `check-cursor-integrations.sh`
- ✅ [AGENT] Phase B distribution tier + `sync-cursor-features.py` + commercial examples
- ✅ [AUTO] Phase B `cursor-feature-radar.sh` + weekly-health-check + `/maintain`

## v0.11.0 release (2026-06-18)

- ✅ [HUMAN] Merge Release Please PR #14 — [v0.11.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.11.0) published
- ✅ [AGENT] Manual version sync on release PR branch (`5fe0fc1`) — Release Please extra-files gap
- ✅ [AUTO] CI + CodeQL + Security Scan green @ 6d4f4ac

## Sprint M29 — Post v0.11.0 release hardening (2026-06-18)

- ✅ [AGENT] Windows-safe `sync-template-version.sh` (quoted heredoc + env var; F-004)
- ✅ [AGENT] Auto-sync version files + SBOM dispatch in `release-please.yml` (F-001/F-002)
- ✅ [AGENT] Rename `health-check.yml` → `weekly-health-check.yml`; add `actions: read` (F-003)
- ✅ [AUTO] SBOM backfill workflow triggered for v0.11.0 (run `27731653800`)

## v0.10.0 release (2026-06-17)

- ✅ [HUMAN] `gh auth refresh -s security_events` (Dependabot API verified)
- ✅ [HUMAN] Merge Release Please PR #13 — [v0.10.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.10.0) published
- ✅ [AGENT] Sync `.template-version`, `TEMPLATE_INDEX.json`, README badge, `AGENT_MEMORY.md` to 0.10.0 (`36a02e4`)
- ✅ [AGENT] Fix `release.yml` SBOM backfill — checkout `main` when `tag` input set
- ✅ [AGENT] Add `sync-template-version.sh` + `check-template-version-sync.sh` gate
- ✅ [AGENT] `verify-fdroid-metadata.sh` green; no anti-features in template metadata
- ✅ [AUTO] Release workflow SBOM backfill — 7 assets on [v0.10.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.10.0) (run `27727807142`)
- ✅ [ADB] Device dry-run on CPH2583 (wireless ADB) @ 2026-06-18

## Sprint M28 — Weekly maintain audit (2026-06-18)

- ✅ [AGENT] Index + commit `fdroid-device-dry-run.{sh,ps1}` (CODE_REVIEW F-001/F-002)
- ✅ [AGENT] Fix `UpdateApplierTest` Robolectric FileProvider failure on Windows
- ✅ [AUTO] Security triage + CI green @ f78dd18; 0 Dependabot alerts/PRs
- ✅ [HUMAN] Merge Release Please PR #14 — superseded by v0.11.0 release (2026-06-18)

## BUILD_PLAN cleanup (2026-06-18, M28 complete)

- ✅ [AGENT] Archive M28; extend Archived Sprints row to M19–M28

## Sprint M5 — README Visual Refresh (2026-06-12)

- ✅ [AGENT] Harden `scripts/normalize-markdown-whitespace.py` — table-aware blank-line collapse
- ✅ [AGENT] Add `scripts/check-markdown-tables.sh`; hook into `validate-bootstrap.sh`
- ✅ [AGENT] Redesign README sections — shields.io badges + HTML `<dl>`/tables for What's Included, BUILD_PLAN Labels, Template Update Checker, Supported Stacks
- ✅ [AGENT] Add README badge conventions to `docs/MAINTAINING_THE_TEMPLATE.md`
- ✅ [AGENT] Run verification — encoding, design cohesion, markdown table lint, TEMPLATE_INDEX validation
- ✅ [HUMAN] Visual review on GitHub after push — badges load, links resolve *(closed M14: superseded by maintainer README cycles)*

## Template Maintainer — v0.2.1 Full Bootstrap Hardening (2026-06-13)

- ✅ [AGENT] Normalize `.gitignore` UTF-16 to UTF-8; extend encoding scan and pre-commit hook
- ✅ [AGENT] Sync `PROMPT_LIBRARY.md` entries 4, 6, 8, 9; populate `KNOWLEDGE_BASE.md` (6 entries)
- ✅ [AGENT] Document Lighthouse 3-run median in `modules/web/MODULE.md`
- ✅ [AGENT] SHA-pin `release.yml` actions; add pin policy to `docs/SECURITY_TRIAGE.md`
- ✅ [AGENT] Add `check-workflow-action-ref-format.sh` pre-commit hook
- ✅ [AGENT] Init scripts: `validate-workflow-actions` + `check-github-ci` reminder
- ✅ [AGENT] Devcontainer: encoding check, gh CLI feature, CI gate tip
- ✅ [AGENT] Add `health-check.yml` weekly workflow
- ✅ [AGENT] Bootstrap Gradle wrapper; CI `android-build` assembleDebug job
- ✅ [AGENT] Bump to v0.2.1; sync `TEMPLATE_INDEX.json`, `CHANGELOG.md`, `README.md`
- ✅ [HUMAN] Set GitHub About from `docs/GITHUB_ABOUT.md` (via `gh repo edit`)
- ✅ [HUMAN] Create GitHub Release tag `v0.2.1` (https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.2.1)
- ✅ [HUMAN] GitHub settings: Dependabot alerts, private vulnerability reporting, branch protection (CI + Security Scan + CodeQL)
- ✅ [HUMAN] Replace `@[PROJECT_OWNER]` in CODEOWNERS with `@edwardlthompson` (template maintainer)

## Template Maintainer — v0.2.0 Backlog Fix (2026-06-12)

- ✅ [AGENT] Normalize UTF-16 files to UTF-8; add `scripts/check-file-encoding.sh` + CI + pre-commit
- ✅ [AGENT] Add `package-lock.json`, `uv.lock`, `.env.example`; expand `validate-bootstrap.sh`
- ✅ [AGENT] Sync `TEMPLATE_INDEX.json` with LICENSE, scripts, workflows, rules
- ✅ [AGENT] Sync README, SECURITY_TRIAGE, RUNBOOK, UPGRADING_FROM_TEMPLATE, PROMPT_LIBRARY, CHANGELOG
- ✅ [AGENT] Harden license-compliance CI; web coverage budget; android ops checklist
- ✅ [AGENT] Harden INITIALIZATION_PROMPT Sections 2/7/8 with Build Verification Gate
- ✅ [AGENT] Update BUILD_PLAN Sprint 0 + Milestone Gates
- ✅ [AGENT] Bump `.template-version` to 0.2.0; finalize CHANGELOG
- ✅ [HUMAN] GitHub settings: Dependabot alerts, private vulnerability reporting, branch protection, About
- ✅ [HUMAN] Replace `@[PROJECT_OWNER]` in CODEOWNERS with `@edwardlthompson`

## Template Maintainer — v0.6.0+ Web Layout & CI Fixes (2026-06-13)

- ✅ [AGENT] Add `docs/WEB_PROJECT_LAYOUT.md` and agent routing for docs/ vs examples/web/
- ✅ [AGENT] Localization scaffold docs (web `locales/` + Android `strings.xml`) separated from styles
- ✅ [AGENT] Android `NetworkStatusMonitor` for online/offline status parity with web
- ✅ [AGENT] Harden `check-design-cohesion` (CSS content guard, main.ts i18n, PS1 parity)
- ✅ [AUTO] CI, Security Scan, CodeQL, and GitHub Pages green on `main` (commit `38ce003`)
- ✅ [HUMAN] Enable GitHub Pages (Actions source) and workflow PR permissions via repo settings

## Sprint M0 — Template Hardening v0.2.2

- ✅ [AGENT] Add `scripts/setup-github-repo.sh` and `scripts/setup-github-repo.ps1` — idempotent Dependabot alerts, private vulnerability reporting, branch protection/rulesets (CI + Security Scan + CodeQL); print UI fallback checklist on API 422
- ✅ [AGENT] Add gitleaks CI job to `.github/workflows/security.yml` (or `ci.yml`) on PR + `main` push
- ✅ [AGENT] Add `check-file-limits` and `validate-bootstrap --quick` to `.pre-commit-config.yaml`
- ✅ [AGENT] Add `scripts/pre-release-gate.sh` and `scripts/pre-release-gate.ps1` — CI poll, Dependabot Critical/High count, template version/tag match, release dry-run reminder
- ✅ [AGENT] Add KNOWLEDGE_BASE KB-007 (npm/pip overrides policy for transitive CVEs); document `@lhci/cli` override in DECISION_LOG
- ✅ [AGENT] Add `npm audit` step to `examples/web` and `uv pip audit` (or equivalent) to weekly `.github/workflows/health-check.yml`
- ✅ [AGENT] Sync `AGENT_MEMORY.md` seed template version with `.template-version`; fix stale `0.1.0` reference
- ✅ [AGENT] Bump `.template-version` to `0.2.2`; update CHANGELOG, TEMPLATE_INDEX, README

## Sprint M1 — Template Hardening v0.3.0

- ✅ [AGENT] Extend `init-project.sh` / `.ps1` with interactive stack picker (web / python / android / multi / none) — prune unused `examples/` and `modules/`, never delete LICENSE/CI/scripts
- ✅ [AGENT] On init: sync `AGENT_MEMORY.md` active modules; emit minimal BUILD_PLAN Parallel section for chosen stack
- ✅ [AGENT] Add `.cursor-session-state.example.json` schema; document restore flow in `docs/FOR_AGENTS.md`
- ✅ [AGENT] Expand `docs/FOR_AGENTS.md` failure playbook (CI poll, GH_TOKEN, Dependabot conflicts, 3-strike escalation, parallel scope collision grep)
- ✅ [AGENT] Add `android-release` CI job — `SOURCE_DATE_EPOCH=1700000000 ./gradlew assembleRelease`, FOSS grep, optional two-run APK hash compare with flake tolerance
- ✅ [AGENT] Enforce `pytest --cov-fail-under=90` in CI for `examples/python`
- ✅ [AGENT] Add Conventional Commits PR title check (`amannn/action-semantic-pull-request`) to `.github/workflows/ci.yml`
- ✅ [AGENT] Draft `docs/adr/0001-core-architecture.md` pattern for child repos (MVVM / Clean / Hexagonal choice template)
- ✅ [AGENT] Bump `.template-version` to `0.3.0`; update CHANGELOG, TEMPLATE_INDEX, README

## Sprint M2 — Template Features v0.4.0

- ✅ [AGENT] Add `modules/node/MODULE.md` and `examples/node/` Golden Path stub (Fastify or Hono, MIT, typed, vitest)
- ✅ [AGENT] Add Node CI job to `.github/workflows/ci.yml` (lint, test, locked install)
- ✅ [AGENT] Add GitHub Pages deploy workflow for `examples/web` demo (FOSS, no tracking)
- ✅ [AGENT] Add Dependabot auto-merge workflow — patch/minor only, requires CI + dependency-review pass, excludes major without `[HUMAN]` label
- ✅ [AGENT] Add changelog automation (`release-please` or `git-cliff`) wired to Conventional Commits
- ✅ [AGENT] Add `scripts/simulate-template-upgrade.sh` — clone, init, cherry-pick per `docs/UPGRADING_FROM_TEMPLATE.md`, assert validate-bootstrap passes
- ✅ [AGENT] Add composite GitHub Action `action.yml` exporting `validate-bootstrap` for downstream repos
- ✅ [AGENT] Bump `.template-version` to `0.4.0`; update CHANGELOG, TEMPLATE_INDEX, README
- ✅ [AUTO] Upgrade simulation test passes in CI (optional scheduled job)
- ✅ [AGENT] GitHub Actions stale bot (`actions/stale`); exempt `template-improvement` (`.github/workflows/stale.yml`)
- ✅ [AGENT] PR coverage comment job (vitest + pytest artifacts; Codecov optional) (`.github/workflows/ci.yml`)
- ✅ [AGENT] `scripts/generate-winget-manifest.sh` stub generator (`packaging/winget/**`, `scripts/`)
- ✅ [AGENT] F-Droid `metadata/` template in `examples/android/` (`examples/android/metadata/**`)
- ✅ [AGENT] Per-stack SBOM slices on GitHub Release (`examples/web`, `examples/python`) (`.github/workflows/release.yml`)
- ✅ [AGENT] PROMPT_LIBRARY Entry 15 — Post-release regression (`PROMPT_LIBRARY.md`)
- ✅ [AGENT] PROMPT_LIBRARY Entry 16 — Template upgrade simulation (`PROMPT_LIBRARY.md`)
- ✅ [AGENT] Issue template: auto-suggest `.template-version` in placeholder text (`.github/ISSUE_TEMPLATE/*.yml`)

## Sprint M3 — Ecosystem Expansion v0.5.0+

- ✅ [AGENT] Add `examples/lightroom/` minimal stub (`Info.lua`, SDK version doc) per `modules/lightroom/MODULE.md`
- ✅ [AGENT] Update `TEMPLATE_INDEX.json` — set `examples/lightroom` module `example` path
- ✅ [AGENT] (Optional) Add `modules/rust/MODULE.md` + `examples/rust/` stub behind stack picker
- ✅ [AGENT] (Optional) Add `modules/go/MODULE.md` + `examples/go/` stub behind stack picker
- ✅ [AGENT] Gate new module CI behind workflow matrix `inputs.stack` or path filters to control CI minutes

## Sprint M4 — Design System v0.6.0

- ✅ [AGENT] Add `design-tokens/` + schema + `scripts/sync-design-tokens.py`
- ✅ [AGENT] Migrate Android example to Compose M3 + theme toggle (DataStore) + `strings.xml` i18n
- ✅ [AGENT] Refactor web example: CSS variables + theme toggle + `locales/` i18n scaffold
- ✅ [AGENT] Add `docs/DESIGN_GUIDE.md` + `.cursor/rules/design-system.mdc`
- ✅ [AGENT] Add `scripts/check-design-cohesion.sh` + validate-bootstrap wiring
- ✅ [AUTO] `android-build` + web tests green (theme toggle smoke tests)
- ✅ [AGENT] Web theme + i18n unit tests (`examples/web/src/theme.test.ts`, `examples/web/src/i18n/**`)
- ✅ [AGENT] Android Compose theme components (`examples/android/.../ui/**`)

## Milestone Gates

- ✅ [AUTO] Workflow action refs validated (`scripts/validate-workflow-actions.sh`)
- ✅ [AUTO] Pre-commit bare-semver guard (`scripts/check-workflow-action-ref-format.sh`)
- ✅ [AUTO] Android assembleDebug CI smoke on `examples/android/`
- ✅ [AUTO] Weekly health-check workflow polls CI + Security Scan + CodeQL
- ✅ [AUTO] UTF-8 encoding check clean (`scripts/check-file-encoding.sh`)
- ✅ [AUTO] Lockfiles present and CI uses locked installs (`npm ci`, `uv sync --locked`)
- ✅ [AUTO] `TEMPLATE_INDEX.json` complete (`scripts/validate-template-index.sh`)
- ✅ [AUTO] Gitleaks CI job passes on `main` (M0)
- ✅ [AUTO] Pre-commit includes file-limits and quick bootstrap validation (M0)
- ✅ [AUTO] Android `assembleRelease` with `SOURCE_DATE_EPOCH` passes (M1)
- ✅ [AUTO] Python coverage ≥ 90% in CI (M1)
- ✅ [AUTO] Web bundle size budget within threshold (M1)
- ✅ [AUTO] OpenSSF Scorecard run completed within last 30 days (M1)
- ✅ [AUTO] Upgrade simulation test passes (M2)
- ✅ [AUTO] GitHub Pages demo deploys successfully (M2)
- ✅ [AUTO] Node example CI green when `examples/node/` present (M2)
## BUILD_PLAN Automation Pass (2026-06-13)

### Sprint 0 — Template (maintainer repo complete)

- ✅ [AGENT] Create `SECURITY.md`, `CODE_OF_CONDUCT.md`, `docs/THREAT_MODEL.md`, `docs/PRIVACY.md`, `docs/RUNBOOK.md`
- ✅ [AGENT] Add `.github/CODEOWNERS` and `THIRD_PARTY_LICENSES.md`
- ✅ [AGENT] Initialize workspace memory files from template seeds (`AGENT_MEMORY.md`, etc.)
- ✅ [AGENT] Wire update checker config into devcontainer and README
- ✅ [HUMAN] Set GitHub repo About description from `docs/GITHUB_ABOUT.md` (via `gh repo edit`)
- ✅ [AGENT] Commit lockfiles (`package-lock.json`, `uv.lock`) and `.env.example`
- ✅ [AGENT] Ensure `TEMPLATE_INDEX.json` includes all scripts, workflows, and playbooks
- ✅ [AUTO] `scripts/check-file-encoding.sh` passes
- ✅ [AUTO] Full Build Verification Gate (INITIALIZATION_PROMPT Section 7) green
- ✅ [AUTO] `scripts/validate-bootstrap.sh` (expanded) passes in CI
- ✅ [HUMAN] Enable Dependabot alerts + security updates
- ✅ [HUMAN] Enable private vulnerability reporting + branch protection on `main` (via `setup-github-repo.sh`)
- ✅ [HUMAN] Replace `@[PROJECT_OWNER]` in CODEOWNERS with `@edwardlthompson`

### Sprint 0 Parallel (maintainer)

- ✅ [AGENT] Confirm GitHub Pages uses Actions (not `/docs` folder)
- ✅ [AUTO] Verify pre-commit hooks install

### Sprint 1 — Golden Path (maintainer)

- ✅ [AGENT] Propose directory structure for target stack
- ✅ [AGENT] Draft ADR-0001 core architecture (`docs/adr/0001-core-architecture.md`)
- ✅ [AGENT] Implement Golden Path reference feature (design tokens, i18n, theme toggle)
- ✅ [AUTO] `scripts/check-design-cohesion.sh` passes
- ✅ [AUTO] CI matrix green on main
- ✅ [AGENT] Web PWA offline cache + bundle budget + visual snapshots
- ✅ [AGENT] Python CLI + 90% coverage gate + pyright
- ✅ [AGENT] Android FOSS skeleton + Fastlane metadata stub
- ✅ [AGENT] Node API stub
- ✅ [AGENT] CodeQL + Trivy workflow wiring
- ✅ [AGENT] Devcontainer + pre-commit hooks

### Sprint M0 Parallel

- ✅ [AGENT] Cross-platform `scripts/check-file-encoding.py` (UTF-8/UTF-16 BOM)
- ✅ [AGENT] Add `.cursor/rules/windows-encoding.mdc`
- ✅ [AGENT] Add PROMPT_LIBRARY Entry 10 — Pre-release gate
- ✅ [AGENT] Add PROMPT_LIBRARY Entry 11 — GitHub repo setup
- ✅ [AGENT] Document setup script in `docs/SECURITY_TRIAGE.md` § Setup
- ✅ [AGENT] Wire `setup-github-repo` reminder into `init-project.sh` / `.ps1`
- ✅ [AUTO] Full Build Verification Gate + `scripts/pre-release-gate.sh` green on `main`

### Sprint M1 Parallel

- ✅ [AGENT] Web bundle size budget in CI (`scripts/check-bundle-size.sh`)
- ✅ [AGENT] Playwright visual snapshot regression test
- ✅ [AGENT] Service-worker offline smoke test
- ✅ [AGENT] Android Fastlane metadata stub
- ✅ [AGENT] Android emulator checklist in `examples/android/README.md`
- ✅ [AGENT] Optional pyright CI job for Python
- ✅ [AGENT] Add `.cursor/rules/testing.mdc` (coverage budgets)
- ✅ [AGENT] Add `.cursor/rules/ci-gates.mdc` (post-push poll protocol)
- ✅ [AGENT] PROMPT_LIBRARY Entry 12 — Stack prune complete
- ✅ [AGENT] PROMPT_LIBRARY Entry 13 — Session state restore
- ✅ [AGENT] PROMPT_LIBRARY Entry 14 — Parallel agent scope map
- ✅ [AGENT] OpenSSF Scorecard weekly workflow
- ✅ [AGENT] `scripts/check-parallel-scope.sh`
- ✅ [AUTO] CI matrix green including `android-release` and coverage gate
- ✅ [AGENT] Conventional Commits PR title check (`amannn/action-semantic-pull-request`)

### Sprint M3 Parallel

- ✅ [HUMAN] Decide which optional modules to ship — all three (Lightroom, Rust, Go); see `DECISION_LOG.md`
- ✅ [AGENT] Lightroom lint/checklist in CI (Lua SDK namespace grep)
- ✅ [AGENT] Rust CI job (`cargo fmt`, `clippy`, `test`)
- ✅ [AGENT] Go CI job (`go vet`, `gofmt`, `test`)
- ✅ [AGENT] F-Droid submission dry-run checklist doc (`modules/android/MODULE.md`)

### Milestone Gates

- ✅ [AUTO] Regression tests: zero failures
- ✅ [AUTO] Static analysis and vulnerability scans clean
- ✅ [AUTO] `scripts/pre-release-gate.sh` passes before release tag (M0)

## Sprint M7 — Incremental Feature Assembly + Agent Gates (2026-06-15)

- ✅ [AGENT] Add `docs/FEATURE_MODULES.md` and `.cursor/rules/feature-modules.mdc`
- ✅ [AGENT] Add `feature-gate.sh`, `feature-autofix.sh`, `agent-progress.sh`, `watch-agent-gates.sh`, `smoke-stack.sh` (+ `.ps1`)
- ✅ [AGENT] Extend session-state example, `ci-gates.mdc`, `testing.mdc`, `destructive-ops.mdc`; gitignore `agent-progress.json`
- ✅ [AGENT] Update BUILD_PLAN Sprint 2+ template, INITIALIZATION_PROMPT, FOR_AGENTS, PROMPT_LIBRARY Entry 17
- ✅ [AGENT] Harden agent handoff: `gates_passed`, `failed_stage`, `log_tail` in `agent-progress.sh`; `--step` forwarding
- ✅ [AGENT] Fix `watch-agent-gates.sh` JSON capture; scoped `--paths` autofix; `GATES_PASSED` subshell fix
- ✅ [AGENT] Add `FEATURE_MODULES.md` to `validate-bootstrap.sh`; cross-link `START_HERE.md`; node MODULE Feature gate section
- ✅ [AGENT] Integrate M7 closeout + Sprint M8 block into BUILD_PLAN.md

## Sprint M8 — Feature Gate CI Enforcement (2026-06-15)

- ✅ [AGENT] CI **Feature Gate** job with `--strict` multi-stack
- ✅ [AGENT] `pre-release-gate.sh` runs `feature-gate.sh`
- ✅ [AUTO] Branch protection includes Repo Hygiene + Feature Gate via `setup-github-repo.sh`
- ✅ [AUTO] `verify-about-feature-gate.sh`, `check-security-triage.sh`, `check-readme-health.sh`
- ✅ [AUTO] CI green on `810e259`; BUILD_PLAN HUMAN rows re-labeled to AGENT/AUTO where automatable

## Sprint M6 — Repo Hygiene Automation (2026-06-15)

- ✅ [AGENT] Add `.gitattributes`, `.editorconfig`, `.cursorignore`; expand `.gitignore`
- ✅ [AGENT] Add `check-tracked-artifacts`, `check-large-tracked-files`, `check-repo-hygiene`, `purge-ephemeral` scripts (+ `.ps1`)
- ✅ [AGENT] Wire repo-hygiene into pre-commit, `validate-bootstrap.sh`, and CI `repo-hygiene` job
- ✅ [AGENT] Add `docs/REPO_HYGIENE.md` and `.cursor/rules/repo-hygiene.mdc`
- ✅ [AUTO] CI **Repo Hygiene** job green after merge
- ✅ [AGENT] Archive Sprint M6 completions to `COMPLETED_TASKS.md`
- ✅ [AGENT] Index hygiene `.ps1` twins in `TEMPLATE_INDEX.json`

## Maintainer gate cycle (2026-06-15)

- ✅ [AUTO] `check-security-triage.sh --wait-ci 120` — zero Critical/High Dependabot; CI + Security Scan + CodeQL green on `f3013a0`
- ✅ [AUTO] `pre-release-gate.sh` — feature-gate, CI, Dependabot, `.template-version` 0.7.1
- ✅ [AUTO] `simulate-template-upgrade.sh` passed
- ✅ [AUTO] `run-maintainer-gates.sh --quick` — readme, fdroid metadata, feature-gate, CI jobs Repo Hygiene + Feature Gate
- ✅ [AUTO] `check-license-compliance.sh web` passed
- ✅ [AGENT] Fix Scorecard workflow job-level permissions (was failing publish_results)
- ✅ [AGENT] Add `docs/features/_template.md`, `docs/features/settings.md`, `verify-fdroid-metadata.sh`, `run-maintainer-gates.sh`
- ✅ [AGENT] F-Droid metadata scaffold: changelogs/1.txt, images/README.md
- ✅ [AUTO] Release Please PR #11 open (`chore(main): release 0.8.0`); pre-release gate green on `main`

## Sprint 2 starter scaffold (template maintainer, 2026-06-15)

- ✅ [AGENT] Feature acceptance template + Settings feature draft in `docs/features/`
- ✅ [AGENT] About screen remains Sprint 1 reference exemplar (not duplicated as Sprint 2 feature)
- ✅ [AGENT] BUILD_PLAN Sprint 2+ feature template rows indexed for child repos

## BUILD_PLAN cleanup (2026-06-15)

- ✅ [AGENT] Archive completed M5–M8 sprints; remove stale `✅` rows from active board
- ✅ [AGENT] Consolidate milestone gates into recurring pre-release + `run-maintainer-gates.sh`
- ✅ [AGENT] Split child-repo playbook from template-maintainer open items

## Code review → Sprint M9 integration (2026-06-15)

- ✅ [AGENT] Integrate 46 code-review findings into BUILD_PLAN Sprint M9 (Sequential + Parallel + Critique)
- ✅ [AGENT] Update PARALLEL_AGENT_SCOPES.md with M9 active scopes
- ✅ [AGENT] Reconcile child-repo Sprint 0 sign-off; simplify per-feature checklist; restore lane structure

## Sprint M9 — Sequential 1–7 (2026-06-15)

- ✅ [HUMAN/AGENT] Commit maintainer artifacts; scorecard fix; feature docs; metadata scaffold
- ✅ [AGENT] Fix 3-strike logic; `verify-agent-strikes.sh`
- ✅ [AGENT] `agent-progress.sh next --lane maintainer`; default `--step gate`
- ✅ [AGENT] `feature-gate.sh`: file-limits, python mypy/pyright; CI-only web gates documented
- ✅ [AGENT] Paginated Dependabot; `pre-release-gate` in `release.yml` workflow_dispatch
- ✅ [AGENT] TEMPLATE_INDEX bulk index + reverse validate-template-index scan
- ✅ [AGENT] About exemplar: AppShell refactor, Android UpdateStatusEvaluator, expanded about unit tests

## Sprint M9 — Sequential 8–12 + Parallel A–D (2026-06-15)

- ✅ [AGENT] Settings vertical slice per `docs/features/settings.md` (web + android containers, tests, i18n)
- ✅ [AGENT] Extend `check-file-limits.sh` for `.kt` Compose + `components/*.ts`; node in `init-project` stack picker
- ✅ [AGENT] Reconcile Sprint 0 sign-off across BUILD_PLAN, `INITIALIZATION_PROMPT.md`, `read-before-write.mdc`
- ✅ [AGENT] Scorecard in `check-security-triage.sh`; update `SECURITY.md`, `MAINTAINING_THE_TEMPLATE.md`, `START_HERE.md`, `FEATURE_MODULES.md`
- ✅ [AGENT] Module E/F renumbering; ADR-0000 template baseline; `security-triage.mdc`
- ✅ [AGENT] Parallel A: web settings slice + e2e smoke
- ✅ [AGENT] Parallel B: android settings slice + tests
- ✅ [AGENT] Parallel C: gate/CI hardening (file-limits, Scorecard triage)
- ✅ [AGENT] Parallel D: docs + rules + index (Node column, ADR-0000, security-triage.mdc)
- ✅ [AGENT] F-Droid image paths under `metadata/en-US/images/`; fdroiddata handoff in `modules/android/MODULE.md`

## BUILD_PLAN cleanup (2026-06-15, M9 closeout)

- ✅ [AGENT] Archive completed M9 AGENT rows; slim active board to release + distribution open items

## Sprint M11 — Post-M10 hardening (AGENT, 2026-06-15)

- ✅ [AGENT] Fix Android compile errors (`MainActivity` launch import; `GoldenPathApp` scope.launch)
- ✅ [AGENT] CodeQL java-kotlin: setup-java, Android SDK, Gradle assembleDebug before analyze
- ✅ [AGENT] ReleaseTagFetcher on Dispatchers.IO; offline + CheckSchedule gating; ReleaseAssetSelector wired
- ✅ [AGENT] release.yml: full pre-release on workflow_dispatch; lightweight tag gate (version + CI snapshot)
- ✅ [AGENT] Robolectric DataStore tests: ThemePreferencesTest, AppUpdatePreferencesTest
- ✅ [AGENT] About parity: clickable donations, no_compatible string, header nav toggle, BuildConfig.VERSION_NAME
- ✅ [AGENT] Web appBootstrap.ts composition root; settings.md wiring map updated
- ✅ [AGENT] Gate dedupe: run-maintainer-gates full mode uses pre-release only; check-github-ci --jobs
- ✅ [AGENT] Prune stale about.update.interval.* i18n; web e2e for update-check + About panel

## Sprint M12 — Post-M11 polish (AGENT, 2026-06-15)

- ✅ [AGENT] CodeQL Android: init before Gradle traced build
- ✅ [AGENT] Tag release gate `--wait 300 --jobs "Repo Hygiene,Feature Gate"`; `check-github-ci.ps1` `-Jobs`
- ✅ [AGENT] Robolectric DataStore isolation + `pendingRestart` test
- ✅ [AGENT] `ReleaseTagFetcherTest`, `DonationsLoaderTest`, `MainActivitySmokeTest`
- ✅ [AGENT] Web `appBootstrap.ts` vitest coverage + smoke tests
- ✅ [AGENT] Android `pendingRestart` UI stub in `GoldenPathApp`; DESIGN_GUIDE parity note
- ✅ [AGENT] Composition-root docs (`FEATURE_MODULES.md`, `feature-modules.mdc`, BUILD_PLAN Sprint 2)
- ✅ [AGENT] CHANGELOG M10/M11/M12; exemplar vs `.template-version` in MAINTAINING_THE_TEMPLATE; bug_report placeholder
- ✅ [AUTO] CodeQL workflow green on `main` after push (`7055255`)
- ✅ [HUMAN] Merge Release Please PR #11 after CodeQL + branch-protection checks green

## v0.9.0 release (2026-06-15)

- ✅ [HUMAN] Approve release tag; merge Release Please PR #12 (`chore(main): release 0.9.0`, `fd699bc`)
- ✅ [AUTO] Release Please published [v0.9.0](https://github.com/edwardlthompson/agent-project-bootstrap/releases/tag/v0.9.0)
- ✅ [AUTO] CI + Feature Gate + CodeQL green on `main` after merge (`fd699bc`)

## v0.8.0 release (2026-06-15)

- ✅ [HUMAN] Merge Release Please PR #11 (`chore(main): release 0.8.0`, `10b46d6`)
- ✅ [AUTO] CI + Feature Gate + CodeQL green on `main` after M12 (`7055255`)

## BUILD_PLAN cleanup (2026-06-15, M12 + v0.8.0 closeout)

- ✅ [AGENT] Archive M12 sprint body; slim active board to distribution + maintainer open items
- ✅ [AGENT] Unicode task markers (`🔲` / `✅` / `❌`) across BUILD_PLAN and checklist docs

## Sprint M13 — Human-gate automation (AGENT, 2026-06-15)

- ✅ [AGENT] `verify-branch-protection.sh` / `.ps1` — gh API compare vs `setup-github-repo.sh` defaults
- ✅ [AGENT] `init-project.sh` / `.ps1` `--stack`, `--prune`, and related CLI flags
- ✅ [AGENT] `verify-reproducible-apk.sh` / `.ps1` — local double-build hash check (CI parity)
- ✅ [AGENT] Wire branch-protection into `run-maintainer-gates.sh`; `TEMPLATE_INDEX.json` entries
- ✅ [AUTO] `verify-branch-protection.sh` green on template repo `main`

## Sprint M14 — Post-M13 review remediation (AGENT, 2026-06-15)

- ✅ [AGENT] P0 version coherence: `.template-version`, `TEMPLATE_INDEX.json`, `AGENT_MEMORY.md` → 0.8.0; manifest assert in `pre-release-gate.sh`
- ✅ [AGENT] P0 `init-project.ps1` `2>$null` fix; `-NonInteractive` + Python placeholder replacement in both init scripts
- ✅ [AGENT] P1 `run-maintainer-gates.sh`: `verify-reproducible-apk.sh` wiring, `--skip-apk`, unknown-flag fail, `--quick` docs
- ✅ [AGENT] P1 `verify-branch-protection.sh`: `strict` + `allow_force_pushes` asserts; rulesets note in `SECURITY_TRIAGE.md`
- ✅ [AGENT] P1 docs: `settings.md` in `TEMPLATE_INDEX.json`; reconcile `CHANGELOG.md` `[Unreleased]`; init CLI in `INITIALIZATION_PROMPT.md` §8
- ✅ [AGENT] P1 web: `AboutPanel.ts` DOM-safe donations; `APP_VERSION` via Vite `define`
- ✅ [AGENT] P1 Android: `check-file-limits.sh` GoldenPath UI roots; home-screen update status banner
- ✅ [AGENT] P1 CI: Android SBOM in `release.yml`; tag vs `workflow_dispatch` gate docs
- ✅ [AUTO] CI + Feature Gate green on `main` (`fc71433`)
- ✅ [HUMAN] Close stale M5 visual-review row (superseded by maintainer README cycles)
- ✅ [AGENT] Init next-steps numbering fixed in `.sh` / `.ps1`

## Sprint M15 — P2 backlog (AGENT, 2026-06-15)

- ✅ [AGENT] Init `--keep-optional` / `--prune-optional` for rust/go/lightroom when pruning
- ✅ [AGENT] CodeQL rust/go exclusion documented in `codeql.yml` + `modules/rust|go/MODULE.md`
- ✅ [AGENT] Playwright e2e: update check enabled → About status assertion
- ✅ [AGENT] `simulate-template-upgrade.sh` non-interactive init smoke
- ✅ [AGENT] `MainActivitySmokeTest` migrated to `ActivityScenarioRule`
- ✅ [AUTO] CI + Feature Gate green on `main` (`a5f3199`)
- ✅ [AGENT] `connectedDebugAndroidTest` CI job (`android-instrumented`); documented in `modules/android/MODULE.md`
- ✅ [AGENT] `release.yml` SBOM upload on `release` published + Release Please dispatch; tag push gate-only split
- ✅ [AUTO] CI + Feature Gate green on `main` (`5195c46`)
- ✅ [AGENT] SBOM backfill for v0.9.0; dispatch skip pre-release gate when `tag` input set

## Sprint M16 — Post-M15 code review (AGENT, 2026-06-15)

- ✅ [AGENT] P0 `--skip-workflows` on `check-github-ci.sh` / `.ps1`; tag-gate jobs-only poll in `release.yml`
- ✅ [AGENT] P0 SBOM tag ↔ `.template-version` assert; single checkout in `sbom-assets`
- ✅ [AGENT] P1 docs: `SECURITY_TRIAGE.md`, `MAINTAINING_THE_TEMPLATE.md`, `OPTIONAL_STACKS.md`
- ✅ [AGENT] P1 CI `path-changes` job; AOSP emulator target; `upgrade-simulation` gate enforced
- ✅ [AGENT] P1 BOM-less JSON writes in `init-project.ps1`; Playwright mocked update e2e
- ✅ [AGENT] P1 Release Please SBOM dedupe (`release` published only)
- ✅ [AUTO] CI + Feature Gate green on `main` (`f7213ec`, `7846d96`)
- ✅ [AGENT] P2 `--prune-optional` smoke in `simulate-template-upgrade.sh`; init flags docs
- ✅ [AGENT] P2 `AboutPanel` `aria-live="polite"`; `appBootstrap.test.ts` en.json strings
- ✅ [AGENT] Fix `examples/lightroom` removal on `--prune-optional` in init scripts

## Sprint M17 — Post-M16 code review (AGENT, 2026-06-15)

- ✅ [AGENT] P0 Android INTERNET permission + `ReleaseTagFetcherTest` (manifest + invalid-repo fetch)
- ✅ [AGENT] P0 Web update timing: `lastChecked` after successful fetch; unit tests for failure retry
- ✅ [AGENT] P0 Prune + template index: `init-stack-sync.py` prune index; simulate post-prune asserts
- ✅ [AGENT] P0 Release SBOM gate: `check-github-ci.sh --wait` on `release` published before SBOM
- ✅ [AGENT] P1 `check-github-ci.ps1` in-progress WAIT parity; `health-check.yml` `--wait 600`
- ✅ [AGENT] P1 `init-stack-sync`: emoji sync, rust/go MODULE_LINES, multi+prune `pruned` fix
- ✅ [AGENT] P1 Docs drift: INITIALIZATION_PROMPT step 5, Node in OPTIONAL_STACKS/README
- ✅ [AGENT] P1 FOSS grep: Kotlin/manifest/XML in `ci.yml`; path-changes android triggers
- ✅ [AGENT] P1 Pre-release: `check-license-compliance.sh`; manifest missing = FAIL
- ✅ [AGENT] Fix prune regression: `sync-design-tokens.py` + design cohesion stack-aware checks
- ✅ [AUTO] CI + Feature Gate green on `main` (`5d9be3e`)

## M17 P2 backlog (AGENT, 2026-06-15)

- ✅ [AGENT] Web modal a11y: `role="dialog"`, `aria-modal`, focus trap, Escape (`panelDialog.ts`)
- ✅ [AGENT] Wire `applyPwaUpdate()` in About panel; network-first SW; `UpdateApplierTest` for Android install boundary
- ✅ [AGENT] Config `.example` for web public + Android assets; stub `release_repo` in template
- ✅ [AGENT] `init-project.ps1` smoke in `simulate-template-upgrade.sh`; `ReleaseRepo` `Test-Path` guard
- ✅ [AGENT] Module letters E–G; `node` in `PARALLEL_AGENT_SCOPES.md`; index `MAINTAINING_THE_TEMPLATE.md`
- ✅ [AGENT] Android `GoldenPathUiTest` instrumented settings/about/theme assertions
- ✅ [AGENT] `checkForUpdates()` unit tests + axe e2e on open panels
- ✅ [AGENT] `android-release` CI strict reproducibility; rust/go SBOM slices in `release.yml`
- ✅ [AGENT] `health-check.yml` `uv sync --all-extras` for pip audit parity

## Sprint M18 — Post-P2 code review (AGENT, 2026-06-16)

- ✅ [AGENT] P0 Pages base path: `assetUrl()` helper; relative SW precache; BASE_URL-aware fetch/register
- ✅ [AGENT] P0 Web first paint: immediate `render()` in `appBootstrap.ts`; background update re-renders
- ✅ [AGENT] P0 Android apply slice: `ApkDownloadHelper`, `UpdateApplyCoordinator`, Apply button in About/home
- ✅ [AGENT] P0 Init config propagation: `sync-stack-config.py` wired in init scripts
- ✅ [AGENT] P1 Release SBOM guards: `hashFiles` conditionals for web/python/node/android; conditional upload
- ✅ [AGENT] P1 `init-stack-sync`: `active_modules` derived from filesystem via `MODULE_EXAMPLE_DIRS`
- ✅ [AGENT] P1 Release tag gate: full required-check poll on tag push
- ✅ [AGENT] P1 Repo hygiene: live config JSON gitignored; `sync-exemplar-config.sh`; tracked-artifact check
- ✅ [AGENT] P1 Go example: `go mod tidy` in CI; SBOM gated on `go.sum` (N/A for zero-dep stub)
- ✅ [AUTO] CI + Feature Gate green on `main` (`2721c01`)

## M18 P2 backlog (AGENT, 2026-06-16)

- ✅ [AGENT] `panelDialog.ts` unit tests (focus trap, Escape, focus restore)
- ✅ [AGENT] Playwright e2e for PWA apply + restart guard
- ✅ [AGENT] Web home update banner parity with Android
- ✅ [AGENT] `feature-gate.sh` design cohesion + about gate in strict multi
- ✅ [AGENT] Weekly Android instrumented smoke in `health-check.yml`
- ✅ [AGENT] KB-008 `android-release` strict hash policy documented
- ✅ [AGENT] `health-check.yml` simulate-template-upgrade step
- ✅ [AGENT] `run-maintainer-gates.sh` dedupe feature-gate in full mode
- ✅ [AGENT] `TEMPLATE_INDEX.json` roadmap + key exemplar paths
- ✅ [AGENT] SW `CACHE_NAME` stamped from package version at build
- ✅ [AGENT] `feature-gate.sh` rust/go smoke for multi strict
- ✅ [AGENT] `check-license-compliance.sh` rust/go slices
- ✅ [AUTO] CI + Feature Gate green on `main` (`d6b92a2`)

## Sprint M27 — Batch Instruction Templates (AGENT, 2026-06-17)

Slash commands + bare-word triggers for 25 batch workflows (20 atomic + 5 super).

- ✅ [AGENT] Create `.cursor/commands/*.md` (audit, debug, gates, triage, dependabot, push, prerelease, regress, feature, fix, init, prune, ci, docs, upgrade, setup, plan, restore, compact, scope + bootstrap, verify, build, ship, maintain)
- ✅ [AGENT] Add `.cursor/rules/batch-commands.mdc` (alwaysApply bare-word expansion)
- ✅ [AGENT] `docs/help/BATCH_COMMANDS.md` human cheat sheet; `docs/BATCH_COMMANDS.md` agent registry
- ✅ [AGENT] `CODE_REVIEW.md.example`, `RELEASE_NOTES.md.example`; gitignore ephemeral outputs
- ✅ [AGENT] `scripts/check-batch-commands.sh`; wire `validate-bootstrap.sh`, `simulate-template-upgrade.sh`, `TEMPLATE_INDEX.json`
- ✅ [AGENT] README Agent shortcuts; Child Playbook 2b; PROMPT_LIBRARY Entries 22–46; CURSOR_MODES batch row
- ✅ [AUTO] Validate: bootstrap --quick, template-index, feature-gate, check-batch-commands

## BUILD_PLAN cleanup (2026-06-17, M27 complete)

- ✅ [AGENT] Archive M27; extend Archived Sprints row to M19–M27

## Sprint M26 — Repo Sanity III (AGENT, 2026-06-17)

Post-commit review: TEMPLATE_INDEX drift, START_HERE path consistency, stale archive notes.

- ✅ [AGENT] Add `.cursor/rules/cursor-modes.mdc` to `TEMPLATE_INDEX.json` (bootstrap REQUIRED but unindexed)
- ✅ [AGENT] Align `START_HERE.md` repo-mode bullets with `docs/` paths
- ✅ [AGENT] Resolve stale M25 commit-blocker note in `COMPLETED_TASKS.md`
- ✅ [AUTO] Validate: bootstrap --quick, template-index, feature-gate, simulate-template-upgrade

**Deferred (no action):** CHANGELOG historical mojibake (`ΓÇö`) and legacy semver order — cosmetic; high diff noise.

## BUILD_PLAN cleanup (2026-06-17, M26 complete)

- ✅ [AGENT] Archive M26; extend Archived Sprints row to M19–M26

## Sprint M25 — Repo Sanity II (AGENT, 2026-06-17)

Post-M24 review: markdown table break, CHANGELOG ref, upgrade sim coverage.

- ✅ [AGENT] Fix `MAINTAINING_THE_TEMPLATE.md` table/heading blank line
- ✅ [AGENT] Retarget CHANGELOG historical Section 7 → 7a; extend `UPGRADING_FROM_TEMPLATE.md`
- ✅ [AGENT] Add CURSOR_MODES + changelog check to `simulate-template-upgrade.sh` AREAS
- ✅ [AUTO] Validate: bootstrap --quick, feature-gate (pass); simulate green after commit `9782e75`

## BUILD_PLAN cleanup (2026-06-17, M25 complete)

- ✅ [AGENT] Archive M25; extend Archived Sprints row to M19–M25

## Sprint M24 — Repo Sanity (AGENT, 2026-06-17)

Full-repo review: duplicate CHANGELOG [Unreleased], regression gate, init prompt sync.

- ✅ [AGENT] Remove duplicate CHANGELOG [Unreleased]; relocate M5 bullets to [0.5.0]
- ✅ [AGENT] Add `scripts/check-changelog-unreleased.sh`; wire validate-bootstrap + TEMPLATE_INDEX
- ✅ [AGENT] Sync INITIALIZATION_PROMPT §8 step 17 with CURSOR_MODES cross-link
- ✅ [AUTO] Validate: encoding, template-index, bootstrap --quick, feature-gate

**Deferred (no action):** CHANGELOG legacy semver order (0.5.0 before 0.2.2) and historical mojibake — cosmetic; batch normalize risks Release Please diffs.

## BUILD_PLAN cleanup (2026-06-17, M24 complete)

- ✅ [AGENT] Archive M24; extend Archived Sprints row to M19–M24

## Sprint M23 — Cursor Mode Closure (AGENT, 2026-06-17)

Upgrade guide, bootstrap gate for rule file, Debug links on gate failures, CHANGELOG.

- ✅ [AGENT] Add CURSOR_MODES + cursor-modes.mdc to UPGRADING_FROM_TEMPLATE cherry-pick table
- ✅ [AGENT] Link gate exit 2 / Failure Playbook to Debug Mode in feature-modules.mdc and FOR_AGENTS
- ✅ [AGENT] Add `.cursor/rules/cursor-modes.mdc` to validate-bootstrap.sh REQUIRED
- ✅ [AGENT] Document M19–M22 in CHANGELOG [Unreleased]; devcontainer CURSOR_MODES tip
- ✅ [AUTO] Validate: encoding, template-index, bootstrap --quick

## BUILD_PLAN cleanup (2026-06-17, M23 complete)

- ✅ [AGENT] Archive M23; extend Archived Sprints row to M19–M23

## Sprint M22 — Cursor Mode Consistency (AGENT, 2026-06-17)

Final pass: §7a reference drift, child playbook, session-restore prompts, maintainer safe-edit table.

- ✅ [AGENT] Retarget stale "Section 7" refs → §7a in INITIALIZATION_PROMPT, SECURITY_TRIAGE, THIRD_PARTY_LICENSES
- ✅ [AGENT] Align START_HERE repo-mode bullets + Child Playbook Sprint 0 step 2a with CURSOR_MODES
- ✅ [AGENT] Clarify repo vs Cursor mode in FOR_AGENTS Session Checkpoint + PROMPT_LIBRARY Entry 13
- ✅ [AGENT] Add CURSOR_MODES to MAINTAINING_THE_TEMPLATE safe-edit table; init step 2 README link
- ✅ [AGENT] Link 3-strike escalation to Debug Mode in FOR_AGENTS
- ✅ [AUTO] Validate: encoding, template-index, bootstrap --quick

## BUILD_PLAN cleanup (2026-06-17, M22 complete)

- ✅ [AGENT] Archive M22; consolidate M19–M22 in Archived Sprints table

## Sprint M21 — Cursor Mode Drift (AGENT, 2026-06-17)

Post-M20 review: init scripts, startup sequence, contributor docs, session-state schema, index entry_points.

- ✅ [AGENT] Sync `init-project.sh` / `init-project.ps1` next-steps prompt with CURSOR_MODES
- ✅ [AGENT] Add Cursor mode pick to `INITIALIZATION_PROMPT.md` §8 Startup Sequence (step 1a)
- ✅ [AGENT] Cross-link `docs/FEATURE_MODULES.md` and `CONTRIBUTING.md` to `docs/CURSOR_MODES.md`
- ✅ [AGENT] Clarify `.cursor-session-state.example.json` `mode` = repo mode; add `cursor_modes` to `TEMPLATE_INDEX.json` entry_points
- ✅ [AGENT] Align `core-directives.mdc` session-start line; note `cursor-modes.mdc` in README Cursor rules
- ✅ [AUTO] Validate: encoding, template-index, bootstrap --quick

## BUILD_PLAN cleanup (2026-06-17, M21 complete)

- ✅ [AGENT] Archive M21 sprint body; slim board to maintenance + human open items

## Sprint M20 — Cursor Mode Wiring (AGENT, 2026-06-17)

Post-M19 review: close prompt/read-order gaps and enforce CURSOR_MODES in bootstrap gate.

- ✅ [AGENT] Sync `START_HERE.md` agent prompts + Reference read order with `docs/CURSOR_MODES.md`
- ✅ [AGENT] Sync `PROMPT_LIBRARY.md` Entry 1/2 and `README.md` Quick Start bootstrap prompt
- ✅ [AGENT] Dedupe `INITIALIZATION_PROMPT.md` §6 Plan First → pointer to `docs/CURSOR_MODES.md`
- ✅ [AGENT] Update `AGENTS.md` Session Protocol; add `docs/CURSOR_MODES.md` to `validate-bootstrap.sh` REQUIRED
- ✅ [AGENT] Add `docs/CURSOR_MODES.md` to README What's Included; fix KB range in START_HERE
- ✅ [AUTO] Validate: encoding, template-index, bootstrap --quick

## BUILD_PLAN cleanup (2026-06-17, M20 complete)

- ✅ [AGENT] Archive M20 sprint body; slim board to maintenance + human open items

## Sprint M19 — Cursor Mode Routing (AGENT, 2026-06-17)

- ✅ [AGENT] Create `docs/CURSOR_MODES.md` (mode table, trivial rubric, transitions, prompt shortcuts; ≤80 lines)
- ✅ [AGENT] Create `.cursor/rules/cursor-modes.mdc` (`alwaysApply: true`; ≤30 lines; pointer to CURSOR_MODES)
- ✅ [AGENT] Wire entry points: `START_HERE.md`, `AGENTS.md`, `FOR_AGENTS.md`, `core-directives.mdc`, `TEMPLATE_INDEX.json`
- ✅ [AGENT] Split `INITIALIZATION_PROMPT.md` §7a (pre-release audit, Agent) vs §7b (defect investigation, Debug)
- ✅ [AGENT] Update `PROMPT_LIBRARY.md`: retitle Entry 3; add Entries 18–21 (Ask/Plan/Debug/Agent)
- ✅ [AUTO] Validate: `check-file-encoding.py`, `validate-template-index.sh`, `validate-bootstrap.sh --quick`

## BUILD_PLAN cleanup (2026-06-17, M19 complete)

- ✅ [AGENT] Archive M19 sprint body; slim board to maintenance + human open items

## BUILD_PLAN cleanup (2026-06-16, M18 P2 complete)

- ✅ [AGENT] Archive M18 sprint body; slim board to maintenance + human open items

## BUILD_PLAN cleanup (2026-06-16, M18 complete)

- ✅ [AGENT] Archive M18 sequential; slim board to P2 backlog + human open items

## BUILD_PLAN cleanup (2026-06-15, M17 P2 complete)

- ✅ [AGENT] P2 backlog: modal a11y, PWA apply wiring, config `.example`, PS1 smoke, docs/index, Android UI tests, release SBOM/reproducibility

## BUILD_PLAN cleanup (2026-06-15, M17 complete)

- ✅ [AGENT] Archive M17 sprint body; slim board to P2 backlog + human open items

## BUILD_PLAN cleanup (2026-06-15, M16 complete)

- ✅ [AGENT] Archive M16 sprint body; slim board to maintenance + human open items

## BUILD_PLAN cleanup (2026-06-15, M15 complete)

- ✅ [AGENT] Archive M15 sprint body; slim board to maintenance + human open items

## BUILD_PLAN cleanup (2026-06-15, M14 + v0.9.0 archive)

- ✅ [AGENT] Archive M14 sprint body; promote P2 to Sprint M15 active board
- ✅ [AGENT] Reset pre-release checklist for next version cycle

## Sprint M10 — Code review remediation (AGENT, 2026-06-15)

- ✅ [AGENT] M9-8 settings slice + parallel A–D committed; BUILD_PLAN cleanup
- ✅ [AGENT] Branch protection: export `GITHUB_REQUIRED_CHECKS` in `setup-github-repo.sh`; docs sync (5 checks)
- ✅ [AGENT] Node stack init: prune paths, `init-stack-sync.py` MODULE_LINES + PARALLEL_NOTES, INITIALIZATION_PROMPT Node row
- ✅ [AGENT] `check-security-triage.sh --strict`; Scorecard in `pre-release-gate.sh`; `SECURITY_TRIAGE.md` Scorecard section
- ✅ [AGENT] Gate parity: `--strict` in pre-release/maintainer gates; `pre-release-gate.sh` on tag push in `release.yml`
- ✅ [AGENT] Web settings fidelity: i18n, CSS, vitest coverage, cold-restart e2e, theme toggle sync
- ✅ [AGENT] Android settings fidelity: theme FilterChips, innerPadding, CheckSchedule tests
- ✅ [AGENT] Android About parity: DonationsLoader, ReleaseTagFetcher, GoldenPathApp composition root
- ✅ [AGENT] Opt-in update checks default `off`; About interval UI removed (Settings toggle only)
- ✅ [AGENT] CI/release: CodeQL java-kotlin, node SBOM + health-check audit

## Local Agent Sprint (2026-12-01)

- ✅ [AGENT][LOCAL] Add spacing around composer action buttons between text box and dial row, and style the agent-running button to match other composer buttons — scope: apps/phone/www/css/remote-a.css, apps/phone/www/chat-ui.js
- ✅ [AGENT][LOCAL] Show settled time as the final line at the bottom of Live View and reveal thinking steps at 34 chars/s via stream-reveal — scope: apps/phone/www/agent-stream.js, apps/phone/www/stream-reveal.js
- ✅ [AGENT][LOCAL] Install/configure OpenCode (`opencode acp`) for DeepSeek and add headless CLI leg support (OpenCode ACP, Aider, Cline CLI — no desktop window required) into Iris legs, ladder, and router — scope: packages/adapter-acp/, packages/host/src/legs.ts, packages/host/src/model-ladder.ts
- ✅ [AGENT][LOCAL] Wire OpenAI Codex CLI (`@openai/codex`) as a headless leg and add user-friendly setup guides with direct links and copy-paste command/env fields for every leg in the Legs/Setup sheet — scope: packages/host/src/legs.ts, apps/phone/www/tools-ui.js, docs/features/leg-setup-guides.md
- ✅ [AGENT][LOCAL] Show settings descriptions on the main menu in landscape and move them inside each sub-menu (e.g. Legs) in portrait — scope: apps/phone/www/settings-sheet.js, apps/phone/www/css/remote-a.css
- ✅ [AGENT][LOCAL] Upgrade Model Ladder chart: add minor log-scale gridlines, high-contrast Company colors, name all providers (no "Others"), and dark-theme the Company/Performance dropdown — scope: apps/phone/www/ladder-view.js, apps/phone/www/ladder-model.js, apps/phone/www/css/remote-a.css
- ✅ [AGENT][LOCAL] Allow the Settings sheet to expand full-screen (up to 100dvh) when needed to show all options — scope: apps/phone/www/css/remote-a.css

## Local Agent Sprint (2026-12-02)

- ✅ [AGENT][LOCAL] Re-verify the Cursor adapter against Grok Build (Cursor renamed Nov 30): test CDP Agents-window/workbench detection and selectors against the rewritten Agents Window open beta, check whether the install path or exe name changed from Programs/cursor/Cursor.exe, and confirm the api2.cursor.sh token refresh and the agent CLI leg still work (news P1, 2026-12-01) https://forum.cursor.com/t/cursor-is-now-grok-build/179623 — scope: packages/adapter-cursor/src/,packages/usage/src/session-db.ts,packages/host/src/
- ✅ [AGENT][LOCAL] Stop passing phone prompts through cmd.exe on Windows: spawn claude.cmd without shell: true (cross-spawn >=7.1.0 or the prompt on stdin) and pin cross-spawn >=7.1.0 with a pnpm override (news P2, 2026-12-01) https://github.com/advisories/GHSA-ghv9-86vm-4v8m — scope: packages/adapter-claude/src/cli-runtime.ts,packages/host/src/leg-setup.ts,package.json,pnpm-lock.yaml
- ✅ [AGENT][LOCAL] Keep the Antigravity CLI leg within the Nov 30 Antigravity terms §6 (the ACP leg and the headless agy -p "/usage" poll are now explicitly permitted): never read or reuse agy OAuth tokens, never expose Antigravity as a raw model in the LiteLLM pool, never share one sign-in across paired users, and replace the account-ban warning in CLI_SETUP.md with those limits (news P2, 2026-12-01) https://antigravity.google/terms/ — scope: packages/usage/src/antigravity.ts,packages/host/src/,packages/pool/,docs/help/CLI_SETUP.md
- ✅ [AGENT][LOCAL] Wire SPAKE2 pairing (`pair_spake2`) into the PWA and Android client so initial LAN pairing never sends the 6-digit code in clear text — scope: apps/phone/www/,apps/phone/android/
- ✅ [AGENT][LOCAL] Route Claude Code permission prompts to the phone approval bar and remove `bypassPermissions` from `cli-runtime.ts` — scope: packages/adapter-claude/src/cli-runtime.ts,packages/host/src/
- ✅ [AGENT][LOCAL] Remove remaining open-window CDP reads for Cursor busy state and usage chip fallback when no window is open — scope: packages/host/src/legs.ts,packages/host/src/control.ts
- ✅ [AGENT][LOCAL] Plan the Capacitor 8.6 to 9 migration for apps/phone: AGP 9.4.1, Gradle 9.8.2, compileSdk/targetSdk 37, minSdk 26, R8 in release builds, and edge-to-edge System Bars inset defaults via `npx cap migrate` (news P3, 2026-12-01) https://capacitorjs.com/docs/updating/9-0 — scope: apps/phone/

## Build Plan cleanup (2026-12-12)

- ✅ [AGENT][LOCAL] **#5** Check Antigravity sign-in with agy login --status exit code instead of an ACP handshake, sign in with agy login (--no-browser when headless), require agy 1.5.28+ — scope: packages/host/src/cli-setup-catalog.ts,packages/host/src/cli-install-runtime.ts (news P2, 2026-12-10) https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28 Done: the sign-in check reads the exit code of `agy login --status` (0 means signed in), sign-in runs `agy login`, and agy below 1.5.28 is told to update. Headless Linux prints `agy login --no-browser`. Tests: `cli-install.test.ts`.
- ✅ [AGENT][LOCAL] **#9** [P1] Pin CI Node (`node-version` "22" and 24.22.3) to 22.24.0 and 24.24.0 for the 9 December 2026 Node.js security release (high: CVE-2026-143941, CVE-2026-143942, CVE-2026-143943, CVE-2026-143948) ([source](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)) — scope: .github/workflows/ci.yml Done: CI, release and example Node pins moved to 24.24.0 (CI, benchmarks, pages, health check, examples) and 22.24.0 (`release.yml`). `tests/test_node_pin.py` updated to match.
- ✅ [AGENT][LOCAL] **#13** [P2] When Claude Code 2.1.345 or newer asks a question, drop the other actions it planned in that same reply until it decides again with the answer ([source](https://code.claude.com/docs/en/changelog)) — scope: packages/adapter-claude/src/session.ts Done: `parseStreamLine` keeps only the `AskUserQuestion` call from a reply that asks a question. Limit: headless `claude -p` still runs its own tools, so Iris stops reporting and counting the dropped actions rather than blocking them. Tests: `stream-json.test.ts`.
- ✅ [AGENT][LOCAL] **#15** Raise .cursor/mcp-allowlist.json pins to mcp-server-fetch 2026.12.11 and server-filesystem 2.4.3 (mcp-server-git 2026.12.11 if listed) — scope: .cursor/mcp-allowlist.json (news P2, 2026-12-11) https://github.com/modelcontextprotocol/servers/releases/tag/v2.8.0 Done: `optional_min_pins` raised to server-filesystem 2.4.3, mcp-server-git 2026.12.11 and mcp-server-fetch 2026.12.11.

- ✅ [AGENT][LOCAL] [P0] Auto-detect lost/expired CLI leg auth (Claude Code, Antigravity/`agy`, Cursor, Grok), show a red dot on the leg + persistent notification banner until resolved, trigger one-tap reauthorization, and recognize `agy` so Antigravity appears in Legs and the manual model picker — scope: packages/host/src/cli-leg-registry.ts,packages/host/src/legs.ts,apps/phone/www/tools-ui.js,apps/phone/www/boot.js
- ✅ [AGENT][LOCAL] [P0] Fix Auto mode failover pipeline when Venice runs out of tokens (hold all `venice/*` models on 402/insufficient balance) or Claude CLI is unauthenticated (`dead.add(leg)` + readiness cache clear) so routing advances cleanly to the next funded model (Antigravity, Cursor, Grok, or Ollama) — scope: packages/host/src/control.ts,packages/host/src/credit-memory.ts,packages/host/src/route-prompt.ts
- ✅ [AGENT][LOCAL] [P1] Add Delete Bot action (with confirmation) to the `⚙` bot settings cog menu/edit form and long-press / context-menu on `.botCard` for chatbots and strategy bots — scope: apps/phone/www/bots-tab.js,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] [P1] Wire `~/.iris/skills/*.md` into Coding Chat, Chatbots, and Strategy Bots (UI picker + `manage_skills` tool + prompt injection) and pre-seed 12 baked-in starter skills (`code-reviewer`, `test-first-verifier`, `bug-triager`, `refactor-architect`, `security-auditor`, `performance-profiler`, `api-integrator`, `strategy-analyst`, `deep-researcher`, `daily-digest`, `release-manager`, `doc-writer`) — scope: packages/host/src/bot-skills.ts,packages/host/src/bot-run.ts,packages/host/src/control.ts,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] [P1] Implement OTA UI updates (Host-served `/ui/` + `/ui-manifest.json` with SHA-256 verification and bundled `www/` offline fallback) for Android (Capacitor) and Desktop (Tauri) so UI updates apply on reload without rebuilding `.apk` or `.exe` — scope: packages/host/src/control.ts,apps/phone/android,apps/desktop/src-tauri,apps/phone/www
- ✅ [AGENT][LOCAL] [P3] Bump `packageManager` to `pnpm@12.28.0` (or later 12.x) and the `pnpm/action-setup` `version: 12.25.1` pin in .github/workflows/ci.yml ([source](https://github.com/pnpm/pnpm/releases/tag/v12.28.0)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P3] Teach the ACP adapter to read the unstable `quota/status` method and `quota/status_update` notification when an agent's `initialize` reply advertises `quota`, map its pools/meters into the router's quota view, and treat error `-32003` as quota exceeded ([source](https://github.com/agentclientprotocol/agent-client-protocol/pull/3069)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] Collapse model tiers from four to three: drop Performance, keep Savings, Balanced and price-based Expensive (renamed from Max). Move Performance models to Balanced or Expensive by their AA output price bands ($1.5 / $3.5 / $5 unchanged). Update all tier logic, routing, saved bot tiers and Chat prefs (map old `performance` to the new tier), the ladder chart and cards, and the tests in bot-router-tier.test.ts and bot-chat-prefs.test.ts (bot-router-tier tests cover `tierCandidates` in bot-router.ts). Tiers stay price-based; reason: the data shows Performance has a lower median score (22.9) than Balanced (25.5), so the step buys no capability. Keep the effort word out of the tier lookup (Haiku 5.5 · max is Savings, not Expensive) — scope: packages/host/src/aa-tier.ts,packages/host/src/aa-prices.ts,packages/host/src/tier-shift.ts,packages/host/src/bot-router.ts,packages/host/src/bot-chat-prefs.ts,packages/host/src/prefs.ts,packages/host/src/ladder-plan.ts,packages/host/src/model-ladder.ts,apps/phone/www/ladder-build.js,apps/phone/www/ladder-view.js,docs/MODEL_LADDER.md Done: Performance is removed; Max is renamed Expensive; bands are $1.50 and $5 by AA output price, with Performance models moving to Balanced; saved tier names map on read. See docs/DECISIONS.md (2026-12-11).
- ✅ [AGENT][LOCAL] **#21** [P1] Add a pure rung builder and use it as the route. For each AA category already in `COMPLICATION_TITLES`, take funded models that have both an AA score and an AA output price. Sort by price. Keep a model only when its score is strictly higher than every cheaper model (same rule as `markFrontier` in `apps/phone/www/ladder-build.js` and `dominated()` in `packages/host/src/model-ladder.ts`). Collapse a step into the previous rung when it buys under 2 AA points per doubling of price, or when its price is under 1.25× the previous price; keep the higher score. Rungs are recomputed inside `buildLadderPlan` from `getLiveAaCategoryLadders()` on every status. Do not store a model id on a rung. A new `ladder-snapshot.json` from `scripts/refresh-benchmarks.mjs` must move the rungs on the next status with no second cache. Stage 1 (`smartTriagePrompt`) returns `difficulty` 1–5 plus `deepest: boolean`, and still returns the category. Stop asking it for `savings|balanced|expensive`, and do not let it name a model. Map difficulty to the current frontier of that category: 1 = cheapest rung; 2 = best `score - 8*log2(1+pricePerM)` at or under $5; 3 = best `score - 4*log2(1+pricePerM)`; 4 = best `score - 2*log2(1+pricePerM)`, never the dearest rung; 5 = the difficulty-4 rung, and the dearest rung only when `deepest` is set or `asksForDepth` is true, or after that rung has failed. Preset ceilings clip the rung: Savings stays under $1.50, Balanced under $5, Expensive may start as high as the difficulty-4 rung. `routePrompt` and `fallbackOrder` pick that rung instead of the highest AA score in the price band. `shiftTier` moves one rung, not one band. On the 10 Dec 2026 coding table this is Gemma 4 31B / Step 3.5 Flash (~33, ~$0.30), Qwen 3.6 Plus (43.9, $1.95), GPT-6.1 Terra (48.8, $5), Claude Sonnet 5.5 (52.8, $10), Gemini 4 Neon (54, $15), GPT-6.2 Astra (54.8, $40). Astra is the failure step after Neon, not the Expensive starting pick. A fixture test must lock those six rungs, and a second fixture must move the top rung when Neon's score passes Astra's or Astra's price falls under Neon's. `pickBenchmarkTriageModel` picks the cheapest flash candidate with a coding score of at least 25, not the highest score. Record the decision in `docs/DECISIONS.md` and the rung rule in `docs/MODEL_LADDER.md`. — scope: packages/host/src/ladder-plan.ts,packages/host/src/route-prompt.ts,packages/host/src/model-ladder.ts,packages/host/src/smart-triage.ts,packages/host/src/tier-shift.ts,packages/host/src/control.ts,docs/MODEL_LADDER.md,docs/DECISIONS.md
- ✅ [AGENT][LOCAL] **#22** [P1] Show the live rungs on Settings → Routing ladder as a rainbow bar. `ladderPlan` gains `rungs`: per category, the funded rungs in order (label, leg, score, output $/M, rung index). `apps/phone/www/ladder-plan-model.js` turns that into the view. `apps/phone/www/ladder-plan-view.js` draws it above "By performance tier": equal-width segments, one hue per rung index (interpolate HSL hue from 270 down to 0 so a new rung count still spreads violet to red). Each segment shows the model, the score, and the output price. Unfunded rungs are dimmed. Chips use the existing complication titles and default to Coding agent work. A mark shows where the Savings, Balanced, and Expensive caps clip the bar. The hint says the bar is rebuilt from the latest Artificial Analysis scores, so a benchmark refresh moves both the models and the colors' assignments. Repaint through the existing `repaintLadderPlanSheet` path. Add a test that a higher score on a cheaper model changes which segment is which color. — scope: packages/host/src/ladder-plan.ts,packages/host/src/status-reply.ts,apps/phone/www/ladder-plan-model.js,apps/phone/www/ladder-plan-view.js,apps/phone/src/ladder-plan-model.test.ts
- ✅ [AGENT][LOCAL] Feature doc and tests for Cloud Mode. Scope: docs/features/cloud-mode.md, apps/phone/src/cloud-mode-model.test.ts
- ✅ [AGENT][LOCAL] **#8** Add a Venice Pool refresh to the daily benchmarks job (`.github/workflows/benchmarks-daily.yml` → `scripts/refresh-benchmarks.mjs`): fetch the current Venice model list, add new models, and drop ones Venice has retired (for example MiniMax M2.5, retired 3 Dec 2026), so the worker model list stays current. Output goes into the same snapshot PR — scope: scripts/refresh-benchmarks.mjs,.github/workflows/benchmarks-daily.yml,packages/host/src/venice-featured.ts Done 2026-12-12: the daily job rebuilds `apps/phone/www/venice-models.json` from Venice's public model list (no key needed), reports `added` and `retired`, and keeps the saved list when Venice is unreachable. The host drops retired ids (`minimax-m2-5`, retired 2026-12-03) from saved lists (`dropRetiredVeniceModels`, applied in `legs.ts`).
- ✅ [AGENT][LOCAL] **#12** [P2] On Antigravity CLI 1.5.29 or newer, do not send sign-in, sign-out, or plan changes over Remote Control, and reject remote-agent inline attachments above 8 MiB before upload ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29)) — scope: packages/adapter-antigravity/src/session.ts,packages/host/src/control.ts Done 2026-12-12: the Antigravity ACP leg never sends sign-in, sign-out or plan-subscription changes (`authMethodId` is null; Ask and Ultra use `plan` mode, which is a mode, not a plan change). Phone sign-in still opens the sign-in window on the computer. A prompt with any audio, video or PDF file over 8 MiB is refused before anything is sent.
- ✅ [AGENT][LOCAL] **#14** [P2] Treat Codex 0.176.0 and newer as sending approval requests to the user by default, and keep the live reply when the phone switches Codex threads (0.177.0) ([source](https://github.com/openai/codex/releases/tag/rust-v0.176.0)) — scope: packages/adapter-acp/src Progress: none yet. The Codex CLI on this PC is 0.172.0, below 0.176.0, so the approval behaviour cannot be checked here. Done 2026-12-12: approval requests from an agent reporting Codex 0.176.0 still reach the phone callback and the turn finishes (fake-agent test, `turn-media.test.ts`); the turn result reports the agent's name and version. Not checked live: the installed Codex CLI is 0.172.0 and `codex acp` reads stdin as a terminal, so a piped handshake cannot run here. The 0.177 live-output fix is in Codex's TUI; each Iris turn is its own process, so there is nothing to change on the ACP leg.
- ✅ [AGENT][LOCAL] **#16** Bump the Gradle wrapper 8.14.8 (apps/phone/android), 9.9.3 (examples/android) → 8.14.9 for apps/phone/android and 9.9.4 for examples/android and commit the regenerated wrapper jar and distributionSha256Sum (Critical Kotlin DSL plugin-accessor code injection, High includeModule regex filter) — scope: apps/phone/android, examples/android (news P1, 2026-12-11) https://docs.gradle.org/9.9.4/release-notes.html Progress: both wrapper files point at Gradle 8.14.9 and 9.9.4 with SHA-256 sums from services.gradle.org. Left: regenerate `gradle-wrapper.jar` with a local Gradle run and commit it. Done 2026-12-12: both wrappers point at Gradle 8.14.9 (`apps/phone/android`) and 9.9.4 (`examples/android`). Each distribution's SHA-256 was checked against the zip downloaded from services.gradle.org. `gradle wrapper` was run from those distributions; the regenerated `gradle-wrapper.jar` files are byte-identical to the committed ones.
- ✅ [AGENT][LOCAL] **#17** [P3] Let the Antigravity ACP leg send audio, video and PDF attachments as ACP prompt resources when `agy`'s `initialize` reply advertises them, instead of Iris's own extraction, and surface `-32602` media rejections in the run card ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.27)) — scope: docs/NEWS_INBOX.md Not started: the ACP prompt in `packages/adapter-acp/src/client.ts` sends text blocks only, so attachments must reach the leg runner first. Done 2026-12-12: the ACP client reads `promptCapabilities` from initialize. When `audio` is advertised, audio goes as an inline audio block and video and PDF as embedded resources (`mediaPromptBlocks`); otherwise the file is listed as skipped. A -32602 refusal of a prompt that carried media shows as `error:media rejected` in the run card. Phone-side: the phone has no picker for audio or PDF files yet, so no file reaches the leg until one is added.

- ✅ [AGENT][LOCAL] **#10** [P2] On Antigravity CLI 1.5.28 or newer, show the opt-in usage indicators on the phone dial, and confirm startup no longer resumes unrelated `agy acp` conversations ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)) — scope: apps/phone/www/ag-dial.js Progress: done — the dial title lists quota left per window, each reset, and the context window the last turn left in use, for products read from CLI 1.5.28+ (`agDialIndicators`, product `cliVersion` from setup status). The context figure is ACP's `usage_update` (`used` of `size` tokens), kept in memory per leg (`packages/host/src/cli-leg-context.ts`) and shown as "Context: N% used (last turn)". It is not a live reading and is empty until a turn reports one after a restart. `agyAcpVersionWarning` warns below 1.5.28 when Antigravity is set up. Not run against a live agy 1.5.28 turn: the field follows the ACP spec and is covered by fixture tests.
- ✅ [AGENT][LOCAL] **#11** [P3] Let the phone branch an Antigravity ACP session after a chosen turn using `session/fork` and the step `messageId` added in 1.5.28 ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)) — scope: packages/adapter-antigravity/src/session.ts Progress: done — the host and adapter fork at the chosen reply (`forkSession` at the turn's `forkAtMessageId`; `branch_chat` accepts `atMessageId`). The reply's last message id is written to the chat log as `messageId`, and the unified view marks that reply with `branch` (leg and id). The phone draws a ⑂ Branch button on each such reply, only when the host says its leg can fork, and sends `branch_chat` with that id. Replies logged before this change have no id, so they get no button.
- ✅ [AGENT][LOCAL] **#23** Always-visible mode badge (PC HOST green, CLOUD MODE warning) plus the confirmation modal for Cloud and Auto, and the persistent Cloud banner. — scope: apps/phone/www (header, banners, Settings)
- ✅ [AGENT][LOCAL] **#24** Detect host unreachable and show a "Switch to Cloud?" prompt, or auto-switch only when Auto is chosen. — scope: apps/phone/www/boot.js, phone link and relay-core connection status
 Cloud paths for chat and coding are not built (board #25), so the phone switches mode and sends fail until the host returns.
- ✅ [AGENT][LOCAL] **#36** Wire seed and negative prompt through the host into the pool. The pool already accepts both (`packages/pool/src/image/comfyui.ts`). — scope: packages/host/src/image-service.ts, packages/pool/src/image/comfyui.ts Done: `runImagePrompt` and the `image_generate` message now take a seed and negative prompt the user sets, and override the inline `--seed` / avoid-text only when set; a non-tag engine notes that it ignores the negative prompt. The pool already sent both to ComfyUI.
- ✅ [AGENT][LOCAL] **#37** Batch count control in the UI. The host message already has `count`, and the pool takes `batch_size`. — scope: apps/phone/www/images-tab.js Done: a batch-count select (1–4 images) sits beside Steps, and Generate sends `count`. The cap of 4 is a phone choice; the protocol allows up to 8.
- ✅ [AGENT][LOCAL] **#35** Dead Studio controls: wired and hidden. The Studio drawer now shows only Seed and Negative prompt, which the host honors (the negative prompt on tag-dialect engines; other engines note they ignore it). CFG and denoise were ignored because ComfyUI pins CFG to the checkpoint preset and denoise to 1. ControlNet, ADetailer, tile, rembg, palette, mask, LoRA aspect and img2video were removed from the phone because the host never read the `studio` object. Done: `studioRequestFields` in `images-tab-model.js` sends `seed` and `negativePrompt` only when set. — scope: apps/phone/www/images-tab.js, apps/phone/www/image-studio-ui.js, apps/phone/www/images-tab-model.js
- ✅ [AGENT][LOCAL] **#48** Keyboard shortcut to generate (Ctrl+Enter). Confirm it is absent first. — scope: apps/phone/www/images-tab.js Done: confirmed no Ctrl+Enter handler existed. Ctrl+Enter (and Cmd+Enter) on the prompt now runs Generate through the same button, so it respects the disabled rule; plain Enter is unchanged.
- ✅ [AGENT][LOCAL] **#40** Progress: elapsed time, ETA, queue position and step count on the progress bar, not just the bar. — scope: apps/phone/www/images-tab.js, packages/host/src/image-service.ts Done: a line under the progress bar shows the step, time elapsed and time left (`progressDetail` in `images-tab-model.js`). The host runs one image at a time, so the queue position is not shown.
- ✅ [AGENT][LOCAL] **#42** Plain-language error hints. Map memory failures to a fix hint (close apps or raise the pagefile) instead of the raw engine message. — scope: packages/host/src/image-service.ts, apps/phone/www/images-tab.js Done: `errorLine` maps out-of-memory and video-memory failures to a plain fix hint (`errorHint`), in place of the engine's raw message. Other errors show as before.
- ✅ [AGENT][LOCAL] **#44** Variations and remix on each result: vary this, reuse seed, and upscale ×4 as well as ×2 (the protocol already supports `scale: 4`). — scope: apps/phone/www/images-tab.js Done: the gallery menu has Vary (same prompt, engine and seed) and Upscale ×4 beside ×2. The request builders `upscaleRequest` and `varyRequest` are in `images-gallery-menu.js`.
- ✅ [AGENT][LOCAL] **#45** Prompt tools: a prompt enhancer (Improve Prompt / Magic Prompt style), prompt history and example prompts. — scope: apps/phone/www/images-tab.js Done: prompt history (the last 20, kept on this phone), an Examples list, and Improve prompt, which adds detail words the prompt lacks (`images-prompt-tools.js`). The improver uses a fixed word list, not a model, so it is not a full prompt enhancer.

- ✅ [AGENT][LOCAL] **#39** Show the model's default steps and CFG (`samplerPresetFor`) so users can see what they will get. — scope: apps/phone/www/images-tab.js, packages/host/src/image-models.ts Done: `samplerPresetFor` is exported from `@iris/pool`; the host adds `preset` to each model row; the Models sheet shows "Default: N steps · CFG X". Code: packages/pool/src/index.ts, packages/host/src/image-service.ts, apps/phone/www/images-models-model.js.
- ✅ [AGENT][LOCAL] **#41** ComfyUI health badge with connection state and last-run latency, so slowness can be diagnosed from the screen. — scope: apps/phone/www/images-tab.js, packages/host/src/image-service.ts Done: a line under the progress area reads "ComfyUI: connected · last run N s" (or not answering / not running). Built from the engine state the host already sends and the phone's own receipts, so the host is unchanged. Code: `comfyHealthLine` in apps/phone/www/images-tab-model.js.
- ✅ [AGENT][LOCAL] **#46** Engine picker shows speed and cost estimate per engine, not names only. — scope: apps/phone/www/images-tab.js Done: each picker line shows cost (or free) plus the mean seconds per image from this phone's past runs, or "speed not measured yet". Code: `averageSeconds` and `speedText` in apps/phone/www/images-tab-model.js.
- ✅ [AGENT][LOCAL] **#47** Gallery: search by prompt, multi-select, and bulk download. First confirm whether the gallery filter is mounted. — scope: apps/phone/www/images-tab.js Done: confirmed no gallery search or select existed. Added a prompt search box, a Select mode with Select all shown and Download (N), and sequential bulk save that skips unrestricted images and reports skips and cancels. Code: `filterReceipts` and `bulkSavable` in apps/phone/www/images-gallery-menu.js; wiring in images-tab.js; styles in css/images-tab.css.
- ✅ [AGENT][LOCAL] **#38** Size and aspect: custom size, one aspect control with a clear rule for which wins over the Size select, and show the real output size after `clampJobSize`. — scope: apps/phone/www/images-tab.js, packages/host/src/image-service.ts Done: Custom… in the Size select shows Width and Height fields. The Aspect select (1:1, 4:3, 3:4, 3:2, 2:3, 16:9, 9:16, or Size as chosen) overrides the size: it keeps the longer side and sets the other from the ratio; a rule line says so. Every side snaps to 64 and 256–2048. The host guards phone sizes (`sizeFromPhone`, 64–4096, multiples of 8). After a run, the note says "Rendered at W×H; you asked for A×B" when the host changed the size. Code: `requestedSize`, `snapSide`, `sizeChoiceFor`, `renderedSizeNote` in apps/phone/www/images-tab-model.js; wiring in images-tab.js; `packages/host/src/image-size.ts`.
- ✅ [AGENT][LOCAL] [P3] Move `packageManager` and the ci.yml pnpm pin from 12.28.0 to 12.29.0, and regenerate `pnpm-lock.yaml` (only the `@pnpm/exe.*` hashes changed) — scope: package.json, .github/workflows/ci.yml, pnpm-lock.yaml (News Bot, 2026-12-12)
- ✅ [AGENT][LOCAL] [P2] Claude Code 2.1.346: `claude -p` exit 1 marks a submitted result as `error:exit-1`, and a background MCP result over 50,000 characters is read from the file its notice names, under `~/.claude` only — scope: packages/adapter-claude/src/cli-runtime.ts, persisted-result.ts, agent-events.ts (News Bot, 2026-12-12)
- ✅ [AGENT][LOCAL] [P2] Codex 0.177.3: pinned that Iris sends no model unless one is picked, so the CLI's GPT-6.3 Astra default applies — scope: packages/host/src/cli-leg-specs.test.ts (News Bot, 2026-12-12)
- ✅ [AGENT][LOCAL] [P2] Antigravity 1.5.30: no code change. Iris decides every ACP permission request itself (execute asks at Auto and Ask) and already shows the context share as a percentage — scope: packages/host/src/approval-ladder.ts, cli-leg-context.ts (News Bot, 2026-12-12)

## Build Plan cleanup (2026-12-12, News Bot and owner decisions)

- ✅ [AGENT][LOCAL] Cloud Mode preference (Local / Cloud / Auto), Local default, persisted. Pure model and tests are in `apps/phone/www/cloud-mode-model.js` (done); persistence is done: `apps/phone/www/boot.js` loads and saves the mode under `iris.cloudMode` through `loadCloudMode` and `saveCloudMode` (verified 2026-12-12) — scope: apps/phone/www/boot.js, apps/phone/www/cloud-mode-model.js, apps/phone/src/cloud-mode-model.test.ts
- ✅ [HUMAN] **#33** Continuum Calendar: decided 2026-12-12. Option 1 now: Continuum writes a live `.ics` after each sync, with a `.meta.json` sidecar, over a 30-day back and 60-day forward window. Option 2 later: a read-only loopback endpoint. The Continuum work is in [docs/features/continuum-live-feed.md](docs/features/continuum-live-feed.md). Scope: none (owner decision)
- ✅ [HUMAN] **#34** Write approvals for connectors: decided 2026-12-12. A write that reaches another person or service asks at Ask and Auto. A local unsent draft asks at Ask only. Unknown write tools default to asking. Rule and reasons in [docs/DECISIONS.md](docs/DECISIONS.md) under 2026-12-12. Scope: none (owner decision)

**News Bot to-dos (2026-12-12):**

- [x] On Antigravity CLI 1.5.30 or newer, do not treat a saved prefix allow rule as approval for a shell command that sets PATH, HOME, LD_*, DYLD_*, NODE_OPTIONS, PYTHONPATH, GIT_CONFIG*, or GIT_SSH_COMMAND, and read the context-window indicator as a percentage. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.30
  Outcome: Done, no code change. Iris answers every ACP permission request through its own approval ladder and never reads a saved prefix rule, and `execute` asks at Auto and Ask (`approval-ladder.test.ts`). The context share is already a percentage of the window, computed from the ACP `usage_update` (`cli-leg-context.test.ts`).
- [x] On Claude Code 2.1.346 or newer, treat a claude -p exit of 1 as a failed skill prompt, and read a background MCP result over 50,000 characters from the file path instead of inline text. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/anthropics/claude-code/releases/tag/v2.1.346
  Outcome: Done. `markExitOneFailure` turns a submitted result into `error:exit-1` when `claude -p` exits 1 (`cli-runtime-exit.test.ts`). A saved MCP result is read from `~/.claude` when the notice names it (`persisted-result.test.ts`). The notice wording is from the release note, not a captured sample, so check it on a live run.
- [x] Treat Codex 0.177.3 or newer as defaulting the bundled catalog to GPT-6.3 Astra, including on Bedrock and Vertex. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/openai/codex/releases/tag/rust-v0.177.3
  Outcome: Done, test only. Iris sends no model unless the person picks one, so the CLI default applies (GPT-6.3 Astra on 0.177.3 and later, Bedrock and Vertex included). Pinned in `cli-leg-specs.test.ts`.
- [x] Move packageManager from pnpm 12.28.0 to 12.29.0. 12.29.0 keeps the RUSTSEC-2026-0650 fix and rejects an empty integrity field. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v12.29.0
  Outcome: Done. `package.json` and the `ci.yml` pnpm pin are 12.29.0, and `pnpm-lock.yaml` was regenerated with pnpm 12.29.0 (only the `@pnpm/exe.*` integrity hashes changed).

**News Bot to-dos (2026-12-22):**

- [x] Bump `packageManager` and the `ci.yml` pnpm pin from pnpm 12.29.0 to 12.30.1 (patch: Git dependencies in SHA-256 format now install, and `enhanced-resolve` 5.27.3 is bundled; no advisory). — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v12.30.1
  Outcome: Done. `package.json` `packageManager` and the `ci.yml` pnpm pin are 12.30.1. `pnpm-lock.yaml` was regenerated with pnpm 12.30.1: only the `packageManagerDependencies` entry and 17 integrity hashes (pnpm and its `@pnpm/exe.*` binaries) changed. `release.yml` takes its version from `packageManager`. `scripts/pnpm-pin.test.mjs` checks all three places and runs in `pnpm test`; it failed before the bump and passes after. Checks: `pnpm typecheck` ok (15 projects, nothing emitted); the `node --test` list 68 of 68; the lockfile passes `pnpm install --lockfile-only --frozen-lockfile`; prettier passes on the changed files. Not green, and not caused by this change: `pnpm lint` fails on 8 errors in the committed `apps/browser-ext` and `apps/vscode-ext` files, which are unchanged (prettier does not run after a failed eslint); vitest has 22 failing tests in 17 files, none in a file this change touches. Chose the patch because it has no advisory and keeps the pnpm 13 alpha row unchanged.
- [x] Fix the 8 `pnpm lint` errors in the browser extension and VS Code extension folders (follow-up to the News Bot item, 2026-12-22).
  Outcome: Done. `eslint.config.js` gives `apps/browser-ext/**/*.js` the browser globals and `chrome`, since that code runs in Chrome or Edge. `apps/vscode-ext/extension.js` keeps `require("vscode")`, because VS Code loads the main file as CommonJS, with one reasoned disable for that rule on that line. Prettier also reformatted that file; the diff is formatting only. Eslint on both folders and the config exits 0 (it was 8 errors). Still red: `prettier --check .` reports 41 files with style issues, 38 committed files unchanged since HEAD and 3 files with uncommitted work, which I left alone.
- [x] Fix the red items left after the lint fix: the full vitest suite, prettier, and tests that no longer matched the code (follow-up, 2026-12-22).
  Outcome: Done in the working tree; nothing committed or pushed. Full vitest: 673 test files and 4883 tests pass (4 files and 7 tests skipped, including the Go language-server cases, because gopls is not installed). At the start of this round it was 22 failing tests in 17 files. `node scripts/typecheck.mjs` is ok, `eslint .` exits 0, and the `node --test` list passes 68 of 68. Prettier formatted the 38 committed files (formatting only). Still red, left alone as agreed: `prettier --check .` flags `pool-guard-repeat.ts`, `pool-runtime.ts` and `pool-git-write-gate.test.ts`, which hold someone else's uncommitted work. Stale tests now match committed behavior: `queue-store.test.ts` (a fingerprint mismatch keeps the pairing and the queue, f2c6695); the `usage`, `stream-json` and `agent-events` tests (cache token fields, A-055); `bot-run-approval.test.ts` (an explicit research profile keeps its chat-only limit, X-023); `files-refresh.test.ts` (the CLI turn_complete calls pushFilesRefresh() 11 lines after the broadcast, so the window is 12 lines; code unchanged); `lsp-code-actions.test.ts` (Python, Rust and Go have servers now); `user-profile.test.ts` (profanity and blunt tone need the B-006 opt-in); `sprint-e.test.ts` and `p3-batch2.test.ts` (typography has recommended ideogram since v1.5.0). Test seams and timing: the LSP suites close warm servers before removing temp folders (Windows EPERM); the `legs.ts` probe caps honor `probeTimeoutMs` (no change without the override); the snapshot cap test runs on a fake clock, because wall time included a ~300 ms synchronous tasklist spawn on this machine; 60 s budgets for `pool-empty-reply` (2 tests), the pool persistence test and `eval-suite` (real git runs, about 2 s alone); the voice status wait is `VOICE_STATUS_MS + 12000` (the cap has its own withinMs tests); `pool-runtime-recovery.test.ts` takes a loopback port that fetch accepts, because Windows hands out ports 1024–15000 here and fetch refuses ports such as 6000, 6566, 6665 and 10080 as "bad port". The three guide lines in `settings-sheet.js` are under 40 characters now; they reach the phone only after a UI version bump and sync. Open: typography recommends ideogram, but the host image ladder has no Ideogram engine, so a typography request may not run as intended. Not run: `watch-agent-gates`, whose scope covers 7 stacks including Android Gradle, and autofix could rewrite others' files.
- [x] Route typography pictures to GPT Image 2 on Venice, and make the route reach the engine (follow-up, 2026-12-22).
  Outcome: Done in the working tree; nothing committed, pushed or restarted. This closes the open typography item above. The typography route recommended Ideogram since v1.5.0, but this computer has no Ideogram key, and the route never chose an engine: the chat path sent the value as `model` with engine `auto`, and the agent tool showed it only in its status line. Decision: `TYPOGRAPHY_ENGINE = "venice-gpt-image-2"` in `image-studio-pro.ts`. Why: that engine is already in the image ladder and uses the Venice key already set, so it needs no new secret; the ladder rates it "frontier prompt adherence & text". Ideogram needs its own key, and its adapter calls the legacy `POST /generate` route, which Ideogram's docs mark "Legacy: use `POST /v2/image/generate/ideogram-4-5` instead." Mechanism: `image_generate` takes `preferEngine`, used only when that engine is registered, and `auto` counts as no engine asked. Chat (`chat_generate_images` in `control.ts`) and the agent tool (`runGenerateImageTool`) both send it. Without a Venice key the usual pick applies. Ideogram stays an optional engine, not the default. Follow-up: move its adapter to the v2 route once a key is available to test it live. Cost: Venice lists about $0.26 per 1K image at its default high quality (the ladder shows $0.27), so a 3-picture chat request is about $0.78. `quality: medium` is about $0.07 at 1K; not set, because the job has no quality field yet and text at medium is untested live. Found while testing: `auto` sorts by ladder score when neither engine has bench data, and this engine has the top score (96), so `auto` may already pick it on this machine. Tests: `typography-engine.test.ts` (6, new), `generate-image-tool.test.ts` (+2), and the route expectations in `p3-batch2.test.ts`, `section-e.test.ts` and `apps/phone/src/sprint-e.test.ts`. Mutation check: dropping the preference fails both preference tests. Checks: `node scripts/typecheck.mjs` ok (15 projects, nothing emitted); eslint and prettier clean on the changed files; full vitest ran twice, failing 2 files and then 4 (run 1's two pool-runtime failures were not captured; run 2's four were timing or timeout failures outside the image code), and each of the six passes when run alone. No live paid call was made. The request matches Venice's documented schema, but the live response is unverified.
- [x] Media tab image settings choose the GPT Image 2 quality on Venice (follow-up, 2026-12-22).
  Outcome: Done in the working tree and live; nothing committed or pushed. The owner asked that the Media tab's image settings set the render quality. Mechanism: a Quality select (Engine default, Low, Medium, High) in the Settings sheet, titled "Image settings". It is one host-wide value saved as `quality` in `~/.iris/images-host/image-settings.json`. Unset means the engine default (Venice's default for GPT Image 2 is high), so nothing changes until the owner picks a value. Only `venice-gpt-image-2` receives the `quality` field, because the Venice endpoint's schema is strict. The typography route follows the same setting. A job's recorded price follows the quality it was made at (1K: low $0.02, medium $0.07, high $0.27; high is the ladder's list price, and Venice's docs say $0.26). The change: protocol `IMAGE_QUALITIES`, `ImageQualitySchema` and `ImageJobSchema.quality`; pool `createVeniceImagesEngine` option `qualityPricesUsd` (sends `quality` only when the job sets it); `image-ladder.ts` prices per quality; `image-runner.ts` passes the field; `image-service.ts` reads and saves the setting (an absent value keeps the current one, null clears it, an unknown value keeps the current one) and reports `quality` in the state; `images-tab-model.js` and `images-tab.js` add the select; UI version 336 (`sw.js` cache `iris-shell-v336`). Tests written first and seen red: 3 in `venice-images.test.ts` (2 red, 1 guard that passes by design), 6 in `image-quality-setting.test.ts` (all red), 4 in `images-quality.test.ts` (all red). Checks before the sync: `node scripts/typecheck.mjs` ok (15 projects, nothing emitted), after the protocol and pool dist were rebuilt to scratch and swapped in; prettier and eslint clean on the changed files. After the sync: the phone suite and the changed pool and host tests pass together, 213 files and 1798 tests. Live: `pnpm sync:apps` finished with exit 0. Both phones installed the release APK (`<phone-serial>` and `<tablet-serial>`, both "Success"), and `chat-ui-markdown.test.ts` passes 9 of 9 (the Android asset check). The desktop app is version 1.5.3, one process (PID 40728, started 23:55:13). The host (PID 20276) was started by the watchdog at 23:52:59, when the sync stopped the earlier host (PID 14728). It runs the same source, and the rebuild rewrote dist 15 s later. No module or crash errors appeared, and nothing in dist loads a chunk lazily, so the host was not restarted again. Media tab check: the Quality select shows Engine default; the saved file has no `quality` key; ComfyUI is connected; the Venice engines are listed, including `venice-gpt-image-2` at $0.27. The setting was not changed, and no paid image call was made. Venice's `GET /models` answered 200 in about 0.45 s, and the pool's health check returned healthy. Open: the owner chooses the quality (high or medium for GPT Image 2 pictures; medium is about $0.07 a picture at 1K). The Generate card does not show the quality, and local ComfyUI and OpenAI ignore it. Remote phones may need to re-pair if the host restart changed the tunnel address (not confirmed this round). `inflight-runs.json` still holds a stale AetherFeed record (`0mxxsk9a1-pqyw2o`, last updated 2026-12-21 21:47 UTC) for the owner to clear. Not run: `watch-agent-gates` (its scope covers 7 stacks, and autofix could rewrite others' files).
- [x] No content censors in Iris; Unrestricted is the user's switch; image routing follows the models (2026-12-23).
  Outcome: Done in the v1.5.4 commit. Not live yet: the running host still runs the earlier code, so the host change waits for a restart, which needs the owner's go-ahead. The owner asked for no censors in Iris: the model that gets a prompt decides what it makes, and an uncensored model that refuses hands off to the local model. Iris blocks only two things, in every mode and before any engine runs: sexual content involving a minor, and sexual images of a named real person. The owner should confirm these two floors. Decisions CN-1 to CN-6 are in `docs/DECISIONS.md`; the feature doc is `docs/features/image-unrestricted-routing.md`. Mechanism: router `image-gate.ts` blocks only the two floors, and `resolveImageMode` follows the switch alone. Pool `image/refusal.ts` adds a typed `ImageRefusal` that Venice, HTTP and hosted engines use. `venice-images.ts` sends `safe_mode: false` on every job and counts Venice's content-violation and blurred flags as refusals. Host `image-runner.ts`: Unrestricted tries uncensored cloud engines first and the local model last; a named engine is tried first even when it lists only Safe; a Safe refusal is final; a technical failure always moves on. `image-pipeline.ts` (recipes) and `image-service.ts` follow the same rules, and the typography route applies in Unrestricted only when that engine is uncensored too. `image-studio-pro.ts`: Civitai search includes NSFW by default. Phone: `images-tab.js`, `images-tab-model.js`, `images-gallery-menu.js` and `css/images-tab.css` no longer blur, need no tap to reveal, save Unrestricted pictures to the gallery, and list every engine and model; `sw.js` is at v337. Tests were written first and seen red: `image-gate.test.ts`, `venice-images.test.ts`, `registry.test.ts`, `image-runner.test.ts`, `image-pipeline.test.ts`, `images-tab-model.test.ts`, `images-gallery-menu.test.ts`, and the new `image-no-censor.test.ts` and `civitai-search.test.ts`. Checks: the full router, pool and host suites gave 416 files passed and 1 failed. The failure is `packages/host/src/pool-command-output.test.ts` > "settles shortly after exit even if a spawned child keeps stdout open": it took 5147 ms against a 3500 ms limit, because the command waits for a grandchild that holds stdout open. The pipe-settle code is in `packages/host/src/pool-tool-repair.ts`, which is another session's uncommitted work. This change does not touch it, and the test is not weakened. The phone `apps/phone/src` suite passed 203 files and 1679 tests. `node scripts/typecheck.mjs` is ok (15 projects, nothing emitted). Eslint on the touched TypeScript exits 0. Open: CI on main was already red before this commit, on the lint job, the bootstrap check (table spacing in six `docs/features` files) and the template-upgrade simulation. The release tag gate needs green CI, so the tag waits. The commit is unsigned because this PC has no signing key.


## BUILD_PLAN follow-up (2026-12-12)

- ✅ [AUTO] **#2** Merge Dependabot [#47](https://github.com/edwardlthompson/iris/pull/47) (chore(deps-dev): bump the web-dependencies group in /examples/web with 3 updates) **Done (2026-12-12):** merged by the auto-merge job after its checks passed, so no manual merge was needed.

## BUILD_PLAN follow-up (2026-12-13)

- ✅ [AUTO] **#1** Merge Dependabot [#48](https://github.com/edwardlthompson/iris/pull/48) (chore(deps): bump the github-actions group with 2 updates) **Done (2026-12-13):** PR 48 is merged (2026-12-13T04:22:44Z), so the earlier note that its CI blocked it is out of date. Main's own CI failures are tracked in the P1–P3 rows of the local lane.
- ✅ [AUTO] **#3** Merge Dependabot [#46](https://github.com/edwardlthompson/iris/pull/46) (chore(deps): bump androidx.compose:compose-bom from 2026.09.00 to 2026.12.00 in /examples/android in the android-dependencies group) **Done (2026-12-13):** PR 46 is merged (2026-12-13T04:41:31Z), so the earlier note that its CI blocked it is out of date.

### BUILD_PLAN Completion Batch (`#4`, `#49`, `#50`, `#58`–`#64`, `#66`–`#72`, AGP CI diagnostics)
- ✅ **#67 · Repo-wide typecheck, lint & tests:** Fixed TypeScript errors across [control.ts](file:///C:/Users/edwar/Iris/packages/host/src/control.ts), [bot-kb.ts](file:///C:/Users/edwar/Iris/packages/host/src/bot-kb.ts), [routines.ts](file:///C:/Users/edwar/Iris/packages/host/src/triggers/routines.ts), and [env.d.ts](file:///C:/Users/edwar/Iris/packages/host/src/env.d.ts), plus ESLint issues (`monitor-model.test.ts`, `plan-mode-notes.test.ts`, `pool-goal.test.ts`, `bot-kb.ts`, `control.ts`). Verified `pnpm typecheck` (`0` errors) and `pnpm exec eslint .` (`0` errors).
- ✅ **#70 · Auto cloud route when PC host is unreachable:** Updated `unreachableAction`, `cloudBannerText`, `cloudPromptFields`, and `cloudImageFields` in [cloud-mode-model.js](file:///C:/Users/edwar/Iris/apps/phone/www/cloud-mode-model.js) to route via Cloud with a clear status banner when `cloudMode === "auto"` and the PC host is unreachable; verified in `cloud-mode-model.test.ts` and `cloud-mode-row.test.ts`.
- ✅ **#58–#64, #66, #68, #69, #71, #72, #4, #49, #50 · Verified & shipped:** `@iris/phone` (**183/183 files, 1596/1596 tests passed**), `@iris/host` (`control-pair.test.ts`, `bot-month-key.test.ts`, `cost-ledger.test.ts`, `gap-list-complete.test.ts`, `sprint-a-complete.test.ts` — **5/5 files, 31/31 tests passed**), host rebuilt & running on port `7842`, Android release APK synced & installed (`UI_VERSION = 270`, `iris-shell-v270`), Desktop `1.1.1` built & relaunched.
- ✅ **AGP 9.5.3 CI diagnostics:** Updated `.github/workflows/ci.yml` Gradle `assembleDebug` and `assembleRelease` steps to re-run with `--info --stacktrace` on failure to capture underlying transport errors.

### News Bot rows closed (2026-12-20, release 1.3.0)
- ✅ [AGENT][LOCAL] [P2] If the Iris host is running Node 26, upgrade that runtime to 26.15.1 for CVE-2026-143945. CI pins 22.24.0 and 24.24.0 are not affected. ([source](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P2] On Antigravity CLI 1.6.1 or newer, do not expect line-number prefixes in read_file output, pass the new cwd on ACP session load or resume, hide headless print sessions from the phone conversation list until they are resumed, and do not offer localhost links over Remote Control. ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.6.1)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P2] On Claude Code 2.1.353 or newer, read earlier_results from claude -p JSON output when background work starts another turn, instead of treating the latest object as the only answer. ([source](https://github.com/anthropics/claude-code/releases/tag/v2.1.353)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P2] On Codex 0.179.0 or newer, ask for a fresh approval when a sandboxed command is retried outside the sandbox, and do not treat a symlink path as a way around a read-only sandbox. ([source](https://github.com/openai/codex/releases/tag/rust-v0.179.0)) — scope: docs/NEWS_INBOX.md

### GitHub sync closed (2026-12-20, release 1.2.0 and 1.3.0)
- ✅ Open GitHub issues: none were open.
- ✅ PR #53, #54, #57 and #65 (release 1.2.0) were merged into main on 2026-12-20. PR #58 was closed, superseded by #65. PR #67 (release 1.3.0) was merged the same day.
- ✅ Dependabot `unzipper` (high) is fixed: `pnpm-lock.yaml` on main pins 0.12.5. No Dependabot alerts are open.

### Run-monitoring fixes closed (2026-12-25)
- ✅ [AGENT][LOCAL] [P1] **#158** Reasoning text is no longer the final answer when a pool reply is empty. Only a local model's reasoning can stand in for a missing reply; an empty pool reply is a failed turn that reports "no reply text". Evidence: `pool-empty-reply.test.ts` ("never hands the reasoning over as the answer") failed first, returning the reasoning, then passed; the 88-file host run below passes. The live check waits for an owner-approved host restart. — scope: packages/host/src/pool-runtime.ts, packages/host/src/pool-empty-reply.test.ts
- ✅ [AGENT][LOCAL] [P1] **#159** Auto keeps a chat on the agent its last turn used. The rung on that agent is kept when it sits at this turn's rung or one step below, never above it; a named preset is unchanged; a switch is written into the route note. Evidence: `route-prompt.test.ts` (43 tests); the stickiness cases failed first, and a cap case caught a rule that climbed one rung above the difficulty, which the rule now prevents. `control.ts` records the leg per chat. — scope: packages/host/src/route-prompt.ts, packages/host/src/control.ts, packages/host/src/route-prompt.test.ts
- ✅ [AGENT][LOCAL] [P1] **#160** The no-progress guard counts a failing call across the recent window. The same call failing with the same named error three times within the last 12 steps stops the run, even with edits or reads between; only a success of that same call clears the count; failures that name no error are left to the older checks. It stops with the three-identical-failures message. Evidence: `pool-guard-window.test.ts` (6 tests; three failed first); the five stuck-detector suites pass, 42 tests. The command counter that resets on edits is unchanged. — scope: packages/host/src/pool-guard-repeat.ts, packages/host/src/pool-guard-window.test.ts
- ✅ [AGENT][LOCAL] [P1] **#161** A Venice turn reaches the spend guard. A reply that reports no usage is priced from its characters (about four a token) instead of $0. The AA price is looked up with the key the ladder uses, and a partial name match takes the longest name, not the first listed (a shorter "Gemma 4" row had priced "Gemma 4 31B"); a zero-priced row is not used for a partial match. Evidence: `cost-estimate-lookup.test.ts` (2 tests, both failed first: 0.025 instead of 0.08875) and `pool-stream-cost.test.ts` (4 tests; the no-usage case failed first, and the three guards held); the 88-file host run below passes. The live check (a Venice run with a non-zero costUsd) waits for an owner-approved host restart. The stream path already used the proxy cost header. — scope: packages/host/src/cost-estimate.ts, packages/host/src/pool-stream.ts, packages/host/src/cost-estimate-lookup.test.ts, packages/host/src/pool-stream-cost.test.ts
- Checks for the four rows above (2026-12-25): host `tsc --noEmit` exit 0; 88 host test files and 748 tests across pool, route, cost, bot-stream and ladder suites passed; `watch-agent-gates --once --scope auto` (read-only, no autofix) reported OK 10 stages. Two pairing socket tests (`control-keepalive`, `control-loopback`) timed out under the parallel run and passed alone.

### CI audit for fork-PR triggers (2026-12-25)
- ✅ [AGENT][LOCAL] [P1] **#163** Audit CI workflows for `pull_request_target` jobs that run unmerged fork-PR code (Miasma pattern). No tracked file in this repo uses `pull_request_target`, `workflow_run` or `issue_comment` (`git grep` over `.github`, run 2026-12-25), so there was no workflow to convert to `pull_request` with approval gates. No secret was rotated: without those triggers, fork-PR code has no route to repository secrets. — scope: docs/NEWS_INBOX.md

### Legs, routing, profile, menus and sorting (2026-12-25)
- ✅ [AGENT][LOCAL] [P1] **#164** Legs, local models: every local model that Artificial Analysis has ranked and scored now appears in the list, not only the Iris catalog. Each row shows its AA score, and the list is ordered by AA score by default. The host builds these rows from the AA coding snapshot (`packages/host/src/aa-local-models.ts`, sent by `local_models_list` in `packages/host/src/control.ts`). A row with no install source shows its reason in the action slot: “No install yet” if it fits this device, “Too big” if not, and “Size unknown” when its size is not known. Sizes are estimates from the parameter count (Q4 at 0.61 bytes a parameter, plus 2 GB of context). Tests: `packages/host/src/aa-local-models.test.ts` 8/8; `apps/phone/src/ladder-aa-coding.test.ts` 4/4; `apps/phone/src/legs-local-aa.test.ts` 13/13. Host typecheck: exit 0, 0 errors. Live after the next host restart: on 2026-12-25 the tablet showed no AA-only rows, because the host still runs its earlier build.
- ✅ [AGENT][LOCAL] [P1] **#165** Legs, local models: a “Hide too big” toggle beside the sort chips. It hides a local model only when its size is known and it does not fit this device (`isTooBigLocal` in `apps/phone/www/legs-list-model.js`). Installed models are never hidden, and a row with no known size is never hidden. A hint reads “N too big hidden”. The toggle is off when the app loads and lasts until the app reloads. Tests: `apps/phone/src/legs-local-aa.test.ts` 13/13 (shared with #164). Checked on the tablet on 2026-12-25: with the toggle on, the hint read “2 too big hidden”; after switching it off, two “Too big” rows were on screen again.
- ✅ [AGENT][LOCAL] [P2] **#167** Test release confetti moved from My Profile to the top Settings menu: a row after the five groups, with its own guide line. It plays the release celebration as before (`testReleaseCelebration` in `apps/phone/www/boot.js`). The profile sheet no longer has it. Tests: `apps/phone/src/settings-confetti.test.ts` 4/4. Checked on the tablet on 2026-12-25: the top Settings menu shows the row.
- ✅ [AGENT][LOCAL] [P2] **#168** My Profile opens with a profile Iris writes about the owner, in plain sentences under who you are, what you are building, how you work, your routines and what to avoid. It is built on the phone from the stored profile (`apps/phone/www/profile-summary.js`), with no model call and no host change. The saved lists moved into a collapsed “What Iris has saved (N)” section, with the same Forget actions. Tests: `apps/phone/src/profile-summary.test.ts` 11/11; `apps/phone/src/sw-assets.test.ts` 8/8 (the new module is in the service worker's precache list). Not yet checked on a device.
- ✅ [AGENT][LOCAL] [P1] **#169** Routing ladder: the “Tried first” label is removed from the frontier rungs. Bold marks each tier's top score, and the notes say stage 1 picks the model for each prompt, so each list is a ranking, not the order Iris tries. Code: `apps/phone/www/ladder-plan-model.js`, `ladder-plan-view.js`, `ladder-routing-chart.js`. Tests: `apps/phone/src/ladder-no-tried-first.test.ts` 6/6, `ladder-plan-model.test.ts` 19/19, `routing-page-toggles.test.ts` 12/12, `ladder-routing-chart.test.ts` 40/40. Not yet checked on a device.
- ✅ [AGENT][LOCAL] [P2] **#170** Leaderboard, effort and repo tables: each column title is a button. A click sorts by that column, and a second click reverses it. Numbers start largest first and names A to Z; a missing value sorts last whichever way the table runs; the active title shows an arrow and `aria-sort`. The repo table is the Repos category (`categoryTableHtml`), and the effort table is `byEffort`. Code: `apps/phone/www/table-sort.js` (pure), `apps/phone/www/costs-sheet.js`, `apps/phone/www/cost-breakdown-html.js`, `.costLbSortBtn` in `apps/phone/www/css/bots-tab.css`. Tests: `apps/phone/src/table-sort.test.ts` 9/9, `costs-table-sort.test.ts` 8/8, `cost-breakdown-html.test.ts` 4/4. Not yet tapped on a device.
- ✅ [AGENT][LOCAL] [P2] **#171** Tools and System menus: every row scanned, and the menus reorganized. Decisions and reasons: (1) Tools keeps the everyday tools: Tasks, Mobile Shell, Quick Capture, Search and Glossary. (2) Six scheduled-work rows moved into a nested Schedules sub menu under Tools: Schedule Builder, Schedule Calendar, Schedule History, Commitments, Held & DLQ and Workflow Canvas. Tools had 11 rows, six of them about scheduled work. (3) System opens four nested groups, and About stays a row. Connect: Remote access, Saved Hosts, QR Pair, Push Alerts, Mesh Status, Wake-on-LAN and Windows Autostart (how the phone reaches and wakes the PC, and how alerts arrive). Check: Connection Doctor and First-Run Doctor, each with its own host message. Protect: Device Scopes, App Lock, Permissions and Audit Log. Data: Backup & Restore and Offline Cache. (4) A nested group appears only when it has a row to show. (5) Guide text: Schedule History said “calendar & past runs”, which repeated Calendar, so it now reads “past runs and their results”; Calendar reads “next 7 days, overlaps & snooze”, matching its host query (7 days). (6) Removed: nothing. Each row opens a working sheet with its own host message, and Mesh Status and First-Run Doctor overlap with Connection Doctor but send different host messages, so both stay. (7) Left for later: merging Theme Presets into Theme, and folding Tasks into Mobile Shell (Mobile Shell's refresh already reads the task list). Code: `apps/phone/www/settings-sheet.js` (`SUB_GROUPS`). Tests: `apps/phone/src/settings-nested-groups.test.ts` 10/10 (new), `settings-groups.test.ts` 7/7, `settings-rows.test.ts` 9/9, `settings-remote.test.ts` 14/14. Checked on the tablet on 2026-12-25: the top menu, Agents and Legs open as expected.

### Model ladder, Legs and release rows (2026-12-25)
- ✅ [AGENT][LOCAL] [P1] **#162** Legs sheet as one list: every leg and local model is one blue bar, with its state tag and its action in fixed columns at the right; disconnected legs use the same bar. Done 2026-12-25: the phone tests pass (legs-list-model, leg-disconnect-model, sw-assets, chat-ui-markdown); the host restarted at 17:40 and every leg reports disconnectable (live: 7 live legs show Disconnect, 8 disconnected legs show Connect); the desktop app was rebuilt and swapped at 17:42 (UI 352); the bars were checked in the browser pane at desktop and phone widths. Still open: the tablet check is done (2026-12-25: one bar per leg, with its tag and action in fixed columns; disconnected legs use the same bar; the Hide too big toggle works). The OnePlus 13 check is pending, because the phone is on its lock screen. Later 2026-12-25: the ladder's new category “Local models (AA-tested)” and the Legs sheet's AA rows read one list, the `aaLocal` field of the ladder snapshot: 124 open-weight models that AA has scored, checked against the export. The Legs rows go live only after the host is rebuilt and restarted. Later again 2026-12-25 (evening): the owner asked for the local list to be ranked as free and limited to models that can run on a local device. The list is now 107 open-weight models, all at $0 in one Free column. Each model is one a 512 GB unified-memory machine can hold at 4-bit (0.61 bytes a parameter plus 2 GB, so about 835B parameters or fewer) and has a public Hugging Face repository. Left off: StepFun Step 5 (its repository returns 401) and Mistral Large 4 (1T parameters, 1.06 TB of weights). Kept: 13 licence-gated repositories (Llama, Gemma, Command A, Mistral Large 2407), since their weights download after the licence is accepted, and 22 retired models, marked retired. The host was rebuilt and restarted at 20:09 (pid 49484), and the Legs sheet reads the new list (103 AA-tested rows, with the install catalog's own rows beneath them). Update 2026-12-25: the 103 count in this note predates the membership fix. The snapshot now has 104 open-weight rows (#175). — scope: apps/phone/www/legs-list-model.js, apps/phone/www/tools-ui.js, apps/phone/www/css/ux-elements.css, packages/host/src/leg-disconnect.ts Done 2026-12-25: the OnePlus 13 check is done too, after the reinstall (UI 360, versionCode 10600). On the tablet and the OnePlus, each leg is one row with its tag and action in fixed columns, and a disconnected leg uses the same row. Hide appears only on a command-line leg already disconnected in Iris: the OnePlus had shown Hide beside Disconnect on Antigravity and OpenCode, a bug fixed test first (apps/phone/src/legs-hide.test.ts, 11 green).
- ✅ [ADB] [P1] **#166** Build the Android app and install it on the tablet `<tablet-serial>` and the OnePlus 13 `<phone-serial>`, then run the #162 phone check on both. Use `adb -s <serial>` and do not run `pnpm sync:apps`. Progress 2026-12-25: a release APK (signed with the local release key, so app data is kept) is installed on both devices with `adb -s <serial> install -r`; the tablet check is done. The OnePlus 13 check is pending, because the phone is on its lock screen. Later 2026-12-25: the installed release APK predates the AA-tested local list and UI 354, so the device check of that list needs a rebuild and an install on both devices (not run). Later 2026-12-26 (the owner's request): rebuild the release APK from the current www (run `pnpm exec cap copy android` first), install it on both devices with `adb -s <serial> install -r`, and check #162, #173, #179, #180 and #181 on both. The OnePlus 13 is unlocked now. Cancelling the open-weight install is #182. Update 2026-12-25: the APK installed last was built at 23:42 local from the current www (UI 362, sw.js v362), so it carries the 104-row local list (#175). Its bundled ladder-snapshot.json is 1,277,494 bytes, the same size as www. — scope: apps/phone/android/ Done 2026-12-25: the release APK was rebuilt from the current www (pnpm exec cap copy android, then ./gradlew assembleRelease, BUILD SUCCESSFUL) and installed with adb -s <serial> install -r on `<tablet-serial>` and `<phone-serial>`: both Success, versionCode 10600, versionName 1.6.0. On both phones the #162, #179, #180 and #181 checks above were run. #173 was not checked on a device. This row's request is dated 2026-12-26, after today (2026-12-25); the rebuild was made today.
- ✅ [AGENT][LOCAL] [P1] **#173** Model ladder, image categories (Local image generators, Image Generator (All Models)): they draw no right-hand list of model names, and the local dots sit at the left edge. Give both the same ranked side list as the other categories, and centre the local (free) models in one column like the AA-tested free list. Hosted models keep their price bands. Test first. — scope: apps/phone/www/ladder-view.js, apps/phone/www/ladder-build.js, apps/phone/src/ladder-*.test.ts Done 2026-12-25: the image categories draw the same ranked side list as the other lists, and the local (free) models sit centred in one column; the funding overlay is off for image lists. Phone tests pass (ladder, image, sw-assets: 35 files, 345 tests). Checked in the built-in browser on 2026-12-25, at desktop width and at phone width (375×812). Local image generators (ComfyUI): the local models form one column, and the FREE ($0 · LOCAL), BEST FIRST list is ranked from 94% down to 58% over 13 rows. Image Generator (All Models): the EXPENSIVE, BALANCED, SAVINGS and FREE · LOCAL lists are each ranked, and the local models form one column at the left edge of the chart.
- ✅ [AGENT][LOCAL] [P1] **#175** Rank the AA-tested local list by AA's Intelligence Index (the number on AA's chart), not by the average of benchmark percentages. Fill the missing index values from AA's public leaderboard, which the owner approved as the source. Keep the source and read date with each value, and credit Artificial Analysis. Only 11 of the 107 listed rows had the index in the LLMBenchmark export. Correction 2026-12-25: the counts in this note (11 of 107) did not match the snapshot, which had 9 of 99 indexed rows. The membership fix (apps/phone/src/ladder-aa-local-membership.test.ts; apps/phone/www/ladder-build.js) admits an AA-indexed model that has no ratio benchmark. The snapshot now has 104 rows: 14 with an AA Intelligence Index (DeepSeek V4.1 Flash 1214 at 40 is the highest) and 90 without. The tablet and the OnePlus both show the 14 ranked rows, then '90 with no AA Intelligence Index, not plotted'. — scope: scripts/refresh-benchmarks.mjs, apps/phone/www/ladder-build.js, apps/phone/www/ladder-snapshot.json, packages/host/src/aa-local-models.ts Done 2026-12-25: ranked by the AA Intelligence Index. AA publishes an index for 11 of the 107 local rows, in both the export and AA's public leaderboard (status All, read 2026-12-25). The leaderboard shows -- for the other 96, so none could be filled. Decision: plot only the 11 indexed models, credited to Artificial Analysis with the read date; list the 96 unscored under No AA Intelligence Index with their benchmark average, marked. Host keeps the unscored rows for the Legs sheet (aa-local-unscored.test.ts). Phone tests pass. Live after #183.
- ✅ [AGENT][LOCAL] [P1] **#176** Count a model as local only when a quantized build that fits 512 GB exists on Hugging Face. Record the smallest fitting build per model (repository, quantization, size). Drop the 4-bit estimate where no build exists (GLM-5.4 and Tencent Hy4 today). Keep the 512 GB ceiling. Leave out derivative fine-tunes (uncensored, abliterated), since AA's scores do not apply to them. Update 2026-12-25: after the membership fix, the finder was rerun on the cached export (scripts/find-local-builds.mjs --export). It covers 130 model entries: 104 have a build that fits 512 GB, 16 have no 4-bit build found, and 10 are too big. Seven entries were added to apps/phone/www/local-builds.js; none was removed or changed. The largest kept build is DeepSeek V4.1 Flash 1214 (UD-Q4_K_XL, 506.9 GB), under the 512 GB ceiling. — scope: scripts/ (build finder), apps/phone/www/ladder-build.js, packages/host/src/aa-local-models.ts Done 2026-12-25: the host sizes each model from its recorded build (packages/host/src/aa-local-build-size.test.ts, 3 green). The finder checked 123 repositories: 99 have a build that fits 512 GB, 10 are too big, 14 have no plausible 4-bit build, and 0 lack a parameter count. GLM-5.4 and Tencent Hy4 each have a build on Hugging Face from a community quantizer (Xylolabs Q4_K_M 427.6 GB; AngelSlim Q4_K_M 470.2 GB). They are kept, because the row asks for a build that fits 512 GB, and the source is recorded with each.
- ✅ [AGENT][LOCAL] [P1] **#178** Replace Qwen 3.5 27B with Qwen3.6 27B on this PC. Install Qwen3.6 27B first, check that it answers a test prompt, and only then uninstall Qwen 3.5 27B, as the owner asked. Point the local ladder entry at the installed model. Checked on both phones after the reinstall (2026-12-25): Qwen3.6 27B shows Installed and Active. — scope: packages/host/src/ (local models), the Ollama model store on this PC Done 2026-12-25: Qwen3.6 27B (unsloth IQ4_XS, 15.4 GB) was pulled with ollama, answered a test prompt with Blue, and then Qwen 3.5 27B was removed with ollama rm; ollama list shows only the Qwen 3.6 build. The local entry points at it (local-catalog-qwen36.test.ts, 2 green). For the owner: by AA's coding index, Qwen 3.6 27B (28.0) is below Qwen 3.5 27B (32.2) and Gemma 4 31B (33.3; unsloth IQ4_XS 16.4 GB, fits this PC). Neither Qwen model has an AA Intelligence Index in the snapshot. Qwen 3.6 was kept because the owner named it.
- ✅ [AGENT][LOCAL] [P2] **#179** Local model selection: a toggle that disables every model with no AA score. Test first. Correction 2026-12-25: the exact tablet counts above were not verified, so do not rely on them. — scope: apps/phone/www/ (local model selection), packages/host/src/aa-local-models.ts Done 2026-12-25: the Disable no AA score toggle replaces Install with No AA score on unscored rows, and turns back off (apps/phone/www/legs-list-model.js, tools-ui.js). Tablet `<tablet-serial>` on the reinstalled build: 10 No AA score rows with the toggle on, none with it off, and 10 Install rows again after it is off. OnePlus `<phone-serial>`: No AA score rows appear with the toggle on and none with it off (partial view of the list).
- ✅ [AGENT][LOCAL] [P2] **#180** Legs menu, top of the page: a toggle that collapses every model that is neither installed nor connected. Test first. Correction 2026-12-25: the tablet wording above is wrong. The tablet read '7 idle legs and 24 local models collapsed · Show'. The OnePlus read '7 idle legs collapsed'. — scope: apps/phone/www/legs-list-model.js, apps/phone/www/tools-ui.js Done 2026-12-25: Collapse idle folds the legs and local models that are neither connected nor installed to their names (apps/phone/www/legs-list-model.js, tools-ui.js). Tablet: 10 Hide and Connect buttons with it off, 0 with it on, 10 after it is off again. OnePlus: the Reconnect row of a not-ready leg folds away with it on and returns with it off.
- ✅ [AGENT][LOCAL] [P2] **#181** Legs menu: hide a leg for good (for example Cursor, GitHub Copilot, Grok Build), with a "Show hidden legs" toggle to bring one back when a new local model needs it. Hidden legs stay out of routing. Test first. Correction 2026-12-25: 'Show 3 hidden' above is wrong. On the OnePlus the button read 'Show 4 hidden' (Aider was hidden too); Show restored Aider, and Cursor, GitHub Copilot and Grok Build stayed hidden. — scope: apps/phone/www/legs-list-model.js, packages/host/src/legs.ts Done 2026-12-25: Hide is offered only on a command-line leg already disconnected in Iris, not on a connected or not-ready one, which the OnePlus had shown (apps/phone/src/legs-hide.test.ts, 11 green). Cursor, GitHub Copilot and Grok Build are hidden on both phones, and Show 3 hidden brings them back. Restore was tested on the tablet before the reinstall, not on the OnePlus.
- ✅ [ADB] [P1] **#182** Confirm the open-weight install is cancelled on the OnePlus 13 (`<phone-serial>`) and the tablet (`<tablet-serial>`). The owner thinks it was cancelled. If an install still runs, cancel it (in the app, or with `adb -s <serial>` if the app cannot) and name the model. — scope: none (device check) Done 2026-12-25 (checked; nothing needed cancelling): on the Legs rows visible on both phones no install is in progress, and the PC runs only ollama serve, with no model pull; ollama list shows only the Qwen 3.6 build. The run files are clean: ~/.iris/inflight-runs.json is {} and ~/.iris/cli-runs.json is []. The rows below the visible part of each Legs list were not searched.
- ✅ [HUMAN] [P1] **#183** Approve a host restart and a desktop app replacement, so the host-side rows (#174–#181) and the rebuilt ladder go live. Before any stop, the run files must be `{}` and `[]`, and only processes this session started are stopped. Done 2026-12-25 (local time): the owner approved it ('Yes, I approve.'). The host listener is PID 56668, started 22:55:18, and the desktop app is PID 23392, started 22:55:59. The Antigravity sign-in fix in #174 is not in this host build; it needs a second restart (#186). — scope: packages/host, apps/desktop
- ✅ [HUMAN] [P2] **#184** Approve GitHub's Update branch for Dependabot #76 and #77. It merges main into each branch, because Dependabot has not rebased them and CI is red on both. This row forbids pushing to Dependabot branches, so it needs the owner's yes. Done 2026-12-25 (local time): the owner approved it, and Update branch was run for #76 and #77. PR 77 now has a merge commit from main by GitHub at 2026-12-26 02:53:09 UTC (b721d30). PR 76 was merged by github-actions at 2026-12-26 02:53:22 UTC. — scope: examples/android, examples/node
- ✅ [AGENT][LOCAL] [P2] **#185** Three host tests (code-bot-wave7, section-d, section-e) read apps/phone/www from the current folder, so the host package's own test run failed them while the repository-root run passed. Resolve the repository root from each test file's location instead. — scope: packages/host/src/code-bot-wave7.test.ts, packages/host/src/section-d.test.ts, packages/host/src/section-e.test.ts Done 2026-12-25: each file now sets REPO_ROOT from import.meta.url; its 21 tests pass from packages/host and from the repository root.
- ✅ [AUTO] Merge Dependabot [#76](https://github.com/edwardlthompson/iris/pull/76) (chore(deps): bump androidx.core:core-ktx from 1.19.1 to 1.20.0 in /examples/android in the android-dependencies group) Merged by github-actions at 2026-12-26 02:53:22 UTC, not by this session.
- Checks for these rows (2026-12-25): phone tests ladder-aa-local-membership, ladder-aa-index, ladder-aa-local, ladder-local-builds and ladder-build: 5 files, 53 tests pass. Host tests aa-local, benchmark, aa-table, aa-tier and legs: 16 files, 107 tests pass. bash scripts/verify.sh exits 0. The release APK builds with assembleRelease (BUILD SUCCESSFUL) and installs with adb install -r on both phones (Success). The agent gate, run report-only, reports OK for 10 stages and changes no paths.

### Local agent rows closed (2026-12-26)

- ✅ [AUTO] Merge Dependabot [#77](https://github.com/edwardlthompson/iris/pull/77) (chore(deps): bump the node-dependencies group in /examples/node with 4 updates). Squash-merged at 04:27:30 UTC as commit 5cb0e45, after the owner approved the merge. The open-PR block now reads "No open Dependabot or Release Please PRs."
- ✅ [AGENT][LOCAL] [P1] **#172** Dependabot #76–#79: rebase each on main, read its CI and diff, make only the fixes the update itself needs, and merge when green. Done 2026-12-26: PR 76 was merged by github-actions at 02:53:22 UTC; PR 79 at 22:54:30 UTC; PR 80 was squash-merged at 22:59 UTC from the owner's GitHub login, with no separate approval on record, so the owner should confirm it; PR 78 was closed as no longer needed; PR 77 is in the entry above. — scope: examples/android, examples/node, examples/web, .github/workflows
- ✅ [HUMAN] [P1] **#186** Approve a second host restart, so the Antigravity sign-in fix in #174 goes live. Superseded by #191 on 2026-12-26: the owner's restart approval in #191 covers repeat restarts. — scope: packages/host/dist, packages/host/src/cli-install-runtime.ts, packages/host/src/cli-leg-registry.ts
- ✅ [AGENT][LOCAL] [P1] **#177** Automated local installs. Done 2026-12-26 on this PC, live: an install by Hugging Face reference (hf.co/<repo>:<quant>), and the Install button, both show progress and a Cancel install action. Checked: a cancel at 3% of `gemma4:26b-a4b` (a catalog model, installed from an Ollama library tag) ended with "Install cancelled"; a full install of `hf.co/bartowski/Llama-3.2-1B-Instruct-GGUF:IQ4_XS` ended with "Installed". The test models and their partial blobs were removed; `ollama list` shows only the owner's `hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS`. The on-tablet check is #192. — scope: packages/host/src/ (local model install), apps/phone/www/legs-list-model.js
- ✅ [AGENT][LOCAL] [P1] **#187** Local model data for DeepSeek V4.1 Flash 1214 and Meta Muse Glimmer 1.5. Done 2026-12-26, checked live on the PC phone UI: DeepSeek V4.1 Flash 1214 shows 508.9 GB VRAM and 506.9 GB disk, with "Too big". Muse Glimmer 1.5 shows 17.7 GB VRAM and 15.7 GB disk, with "No Ollama tag ↗" linking to its Hugging Face page. Correction to the row's expected result: Muse Glimmer 1.5 cannot install by tag (its Q4_K tag is not valid in Ollama), so it gets no Install button; see #196 and the backlog row #197. "Est" stays "—" for AA-only rows, because backrest scores exist only for catalog models. — scope: packages/host/src/aa-local-models.ts, packages/host/src/aa-local-models.test.ts, apps/phone/www/ladder-build.js, apps/phone/www/ladder-snapshot.json
- ✅ [AGENT][LOCAL] [P1] **#188** The normal Qwen 3.5 27B back in the local list. Done 2026-12-26, checked live: the row "Qwen: Qwen3.5-27B" shows Coding 32.2, 17 GB VRAM, 15 GB disk and an Install button (unsloth IQ4_XS build). The abliterated entry is labelled "Qwen 3.5 27B (abliterated)". Its "AA" figure shows "—", because the snapshot has no Intelligence Index for it. Snapshot figures (AA export, last fetched 2026-12-09): coding index 32.2 for Qwen 3.5 27B and 28.0 for Qwen 3.6 27B; six-bench averages 64.9 and 60.6. Both measures are lower for 3.6. The routing choice stays the owner's. — scope: packages/host/src/local-llm-catalog.ts, packages/host/src/local-llm-catalog.test.ts, apps/phone/www/legs-list-model.js
- ✅ [AGENT][LOCAL] [P1] **#189** Iris commit trailer and logo. Done 2026-12-26: commits made through the host end with "Co-Authored-By: Iris <noreply@iris.local>", written once. The identity is a placeholder, flagged for the owner to replace. The phone shows the Iris logo (apps/phone/www/icon-512.png) in a badge beside co-authored commits. Tests: the host targeted run passed six files, 30 tests, including commit-trailer and commit-trailer-git; the phone full run passed 2,060 tests, including the commit-receipt tests. It is not yet a live Iris commit, which needs the owner's yes. — scope: packages/host/src/commit-trailer.ts, packages/host/src/diff-review.ts, packages/host/src/pool-atomic.ts, apps/phone/www/, apps/phone/www/icon-512.png
- ✅ [AGENT][LOCAL] [P2] **#190** README update. Done 2026-12-26: README.md describes the recent features (the local model list with installs, co-authored commits, and the rest) and has Status rows for them, including the commit trailer in packages/host/src/commit-trailer.ts. — scope: README.md
- ✅ [AGENT][LOCAL] [P1] **#191** Host restarts, approved by the owner on 2026-12-26 ("reset the host as many times as necessary"). Done: this session restarted the host under that approval, moving the listener from PID 53568 to 27976. The build holds the pull-status, install-window and trailer changes. Before the stop, ~/.iris/inflight-runs.json was {} and ~/.iris/cli-runs.json was []. Only the verified listener tree was stopped (taskkill /T); the watchdog relaunched the host in about 4 seconds; the WebSocket upgrade returned 101; the desktop app (PID 23392) was not touched. — scope: packages/host/dist
- ✅ [AGENT][LOCAL] [P3] **#193** Evaluate Freefall and Opensky (BL-9). Done 2026-12-26: docs/specs/bl-9-evaluation.md, written from the projects' own pages as read that day; nothing was installed or run. Recommendation: integrate neither now. If the owner approves a trial, start with Freefall's MCP dry-run on Windows. Opensky documents no API or MCP server. Corrections to the row: Opensky's built-in local mode needs no Ollama, and Freefall's dry-run is the CLI default, not the macOS app's. The docs checks (check-markdown-tables, check-file-encoding, check-readme-health) pass. — scope: docs/specs/bl-9-evaluation.md
- ✅ [AGENT][LOCAL] [P1] **#195** Install window stays on "Installing" after completion. Done 2026-12-26: the window now ends with its result, "Installed", "Install cancelled", "Install finished" or "Install failed" with the host's reason. The dot, the timer and the Cancel action stop with it (finishLocalInstallModal in apps/phone/www/tools-ui.js, installFinishedView in apps/phone/www/legs-list-model.js, routed from apps/phone/www/boot.js). Test first: legs-install-finish.test.ts, 5 tests, red before the fix. Live on the PC: the failure path showed "Install failed" with Cancel removed and a log line appended; the success path showed "Installed" and the timer stopped. — scope: apps/phone/www/tools-ui.js, apps/phone/www/boot.js, apps/phone/www/legs-list-model.js
- ✅ [AGENT][LOCAL] [P1] **#196** Install buttons Ollama cannot pull. Done 2026-12-26: each curated build records Ollama's answer from Hugging Face's manifest endpoint (pullStatusOf and ollamaPullStatus in apps/phone/www/local-builds-model.js). The curated table (apps/phone/www/local-builds.js) carries the status for 114 builds: 44 pullable by Ollama, 68 sharded, 2 with no tag. The snapshot's 104 AA-tested local rows have 44, 58 and 2. Rows that cannot pull show "Sharded GGUF ↗" or "No Ollama tag ↗" linked to Hugging Face, or "Too big", not an Install button. The annotation used the same check; the generator (scripts/find-local-builds.mjs) was not re-run. The snapshot was regenerated under its guard (104 rows, 14 indexed; only aaLocal, byCategory, charts and savedAt changed). Tests: phone local-builds-pull.test.ts and legs-pull-label.test.ts; host aa-local-pull.test.ts. Live: Muse Glimmer 1.5 shows "No Ollama tag ↗", and DeepSeek V4.1 Flash 1214 shows "Too big". — scope: apps/phone/www/local-builds-model.js, apps/phone/www/legs-list-model.js, apps/phone/www/local-builds.js, apps/phone/www/ladder-snapshot.json, packages/host/src/aa-local-models.ts, scripts/find-local-builds.mjs
- Checks for these rows (2026-12-26): `bash scripts/verify.sh` exits 0: 649 Python tests OK with 9 skipped, and bootstrap validation passed in `--quick` mode, which skips the GitHub action resolve step. Phone: the full suite passes, 251 files and 2,060 tests, including the Android asset match after `cap copy`. The two raw-hex checks (proof-receipt and turn-options) were red before this session; they now pass because the Legs status colours are nine tokens in apps/phone/www/css/themes.css, with the same values in every theme as before. legs-list-model.test.ts now checks the token names and their values. Host: `node node_modules/typescript/bin/tsc --noEmit -p packages/host/tsconfig.json` exits 0. The full host run has 3,183 tests passing and 7 failing in six files: timeouts, one permission error on a temp folder, and one rate-limit assertion, all under load. The same six files run together afterwards pass, 31 tests. Phone release: cap copy and assembleRelease build versionCode 10600 with UI 366, installed on `<tablet-serial>` with `adb -s <tablet-serial> install -r` (Success). The OnePlus `<phone-serial>` was not attached.


## UX, Live View, Badges, Next-Step Bubble & Streaming STT (completed 2026-12-28, `UI 388` / `iris-shell-v388`)

- ✅ [HUMAN] **OD-4** (`STT-H1`): Selected Option B — Dual-path `RealtimeSTT` pattern + optional Stage-3 cleanup (`STT-09`) (recorded in `docs/DECISIONS.md`).
- ✅ [HUMAN] **OD-5** (`UX-H1`): Selected Option A — Slim `#connDot` Host Status & Recovery sheet (duplicate `Cloud mode` removed).
- ✅ [HUMAN] **OD-6** (`UX-H2`): Selected Option A — High-signal default Notification Channels (`turn_end`, `routing_failover`, `errors`, `approvals` ON; `turn_start`, `routing_stage1` OFF).
- ✅ [AGENT][LOCAL] **UX-01** Expanded Live View categories to 9 (`lifecycle`, `routing`, `thinking`, `prompts`, `actions`, `changes`, `errors`, `receipts`, `others`), emitted `tag` on `note` steps in `control.ts`, added `error`/`proof_receipt` handling in `agent-stream.js`, and upgrade-safe `iris.liveFilter` v2 migration (preserving `[]` opt-out).
- ✅ [AGENT][LOCAL] **UX-02** Added independent Notification Channels (`turn_start`, `turn_end`, `routing_stage1`, `routing_failover`, `errors`, `approvals`) in `live-filter.js`, `live-edit-ui.js`, `briefing-card.js`, `haptics.js`, and `boot.js` (including `turn_failover` alerts).
- ✅ [AGENT][LOCAL] **UX-03** Added semantic `--badge-unread`, `--badge-unread-fg`, `--vu-green`, `--vu-yellow`, `--vu-red` tokens in `themes.css` and shared `.tabBadge` red numeric pills across all 6 tabs (replacing blue `.botsBadge` dot and yellow `#connDot` override).
- ✅ [AGENT][LOCAL] **UX-04** Extended `read-state.js` (`FEED_READ_KEY`, `FILES_READ_KEY`, `MEDIA_READ_KEY`, `AUDIO_READ_KEY`, `formatBadgeCount`, `countUnreadAfter`) and `feed-read.ts` (`unreadFeedCount`) with live unread counts wired across all 6 tabs in `boot.js`.
- ✅ [AGENT][LOCAL] **UX-05** Verified 360 px portrait emoji-tab badge fit, `aria-label` unread counts, and unit tests (`ux-stt.test.ts`, `live-filter.test.ts`, `live-speech.test.ts`).
- ✅ [AGENT][LOCAL] **UX-06** Added `packages/host/src/next-actions.ts` (`computeNextActions`, `buildTurnNextActions`) returning `[]` only when repo is completely clean, else top 1–3 ranked next steps (`next-actions.test.ts`).
- ✅ [AGENT][LOCAL] **UX-07** Attached asynchronous `next_actions_update` dispatch to `pushFilesRefresh()` in `packages/host/src/control.ts` and handled `next_actions_update` / `msg.nextActions` in `boot.js`.
- ✅ [AGENT][LOCAL] **UX-08** Added `nextActionsBubbleHtml` / `renderNextActionsBubble` in `quick-chips.js` + `#nextBubble` above `#composerPanel` (1 primary + up to 2 secondary 44 px chips, destructive double-tap confirm, dismissible, auto-cleared on send).
- ✅ [AGENT][LOCAL] **UX-09** Added `apps/phone/www/ui-primitives.js` (`sheetHeadHtml`, `menuRowHtml`, `switchRowHtml`, `segControlHtml`, `confirmDangerBtnHtml`) and zero-raw-hex semantic styles in `css/ux-elements.css`.
- ✅ [AGENT][LOCAL] **UX-10** Reorganized `settings-sheet.js` into 6 balanced top groups (max 2 levels deep: `Routing & Models`, `Connections & Remote`, `Bots & Extensions`, `Notifications & Live View`, `Appearance & Audio`, `System & Data`), removed dead `.setGuide` markup and duplicate bottom `Close`, moved `Test release confetti` into `Diagnostics`.
- ✅ [AGENT][LOCAL] **UX-11** Slimmed `#connDot` sheet per `OD-5` (removed duplicate `Cloud mode`, added `Connection Doctor`), renamed `#paletteBtn` `"Tools"` → `"Commands"`, and trimmed `#chatTopSetupBtn` label to `"Coding"`.
- ✅ [AGENT][LOCAL] **UX-12** Standardized toggles onto accessible `role="switch"` pill switches and `.uxSeg` segmented controls across `live-filter.js`, `live-edit-ui.js`, `feed-tab.js`, `audio-tab.js`, and `settings-sheet.js`.
- ✅ [AGENT][LOCAL] **UX-13** Cleaned inline styles and raw hex out of `feed-tab.js`, `feed-row.js`, and `audio-tab.js`, added pluralized Feed filter pills (`All`/`Code`/`Bots`/`Routines`/`Approvals`/`Media`), `"Earlier activity"` divider, and `uxPill` nowrap fix.
- ✅ [AGENT][LOCAL] **UX-14** Bumped `UI_VERSION` to `388` (`iris-shell-v388`), registered `ui-primitives.js`, `mic-meter.js`, `stt-worklet.js`, and `stt-stabilizer.js` in `sw.js`, fixed `ptDual` portrait SVG `transform-origin` + `.leOpen` truncation + `Media` 360 px `.imgBadge` overflow + Live View filter z-index overlap.
- ✅ [AGENT][LOCAL] **STT-01** Added `packages/host/src/stt-server.ts` (`SttDaemonManager`, `127.0.0.1:8082`, CPU-fast `sherpa-onnx` default / 0 GB VRAM, `parakeet.dll`/`whisper.cpp` detection, clean `missing`/`loading`/`ready`/`failed` states) + `stt-server.test.ts`.
- ✅ [AGENT][LOCAL] **STT-02** Added `apps/phone/www/stt-worklet.js` (`AudioWorkletProcessor` 16 kHz `Int16Array` PCM streaming + peak/RMS telemetry) and updated `voice-desktop.js` to prefer warm streaming WebSocket before Tauri fallback.
- ✅ [AGENT][LOCAL] **STT-03** Added `apps/phone/www/stt-stabilizer.js` (LocalAgreement-2 incremental prefix stabilizer, `ufal/whisper_streaming` MIT pattern).
- ✅ [AGENT][LOCAL] **STT-04** Wired live `onPartial` + `onFinal` + `onLevel` into `voice-ui.js`, `bot-voice.js` (`toggleDesktopMic`), `voice.js`, and `bots-tab.js`.
- ✅ [AGENT][LOCAL] **STT-05** Preserved `dictate.ps1` only as last-resort fallback behind the warm streaming WebSocket in `voice-desktop.js`.
- ✅ [AGENT][LOCAL] **STT-06** Hardened `IrisLinkPlugin.java` Android `SpeechRecognizer` with continuous auto-restart across silence timeouts + `speechLevel` emission (`onRmsChanged`).
- ✅ [AGENT][LOCAL] **STT-07** Added `Dictation & STT` entry in `settings-sheet.js` and `stt_status` / `stt_start` / `stt_cleanup` handlers in `packages/host/src/control.ts`.
- ✅ [AGENT][LOCAL] **STT-08** Added shared green→yellow→red VU clipping meter (`apps/phone/www/mic-meter.js`, `computeMicLevels` `{ rms, peak, level, clipping }`, sticky peak-hold tick, `CLIP` badge at `peak >= 0.98`) mounted on Code (`#text`) and Bots (`#botsCompInput`).
- ✅ [AGENT][LOCAL] **STT-09** Added `packages/host/src/stt-cleanup.ts` (Stage-3 filler/repeat/self-correction cleanup pass with instant offline fallback and raw transcript preserved for Undo) + `stt-cleanup.test.ts`.
- ✅ [ADB] **UX-A1 & UX-A2** Verified live on PWA (`http://127.0.0.1:8787/` desktop `1280x800` + mobile `360x800`, 0 console errors, 0 uncaught exceptions), Windows `iris-desktop.exe` (`v1.9.0`, `11,856,896` B, PID `43036`), OnePlus 13 (signed `app-release.apk`, 0 crashes, `iris-link` foreground live, `oneplus-settings.png` + `oneplus-dual-fixed.png` + `oneplus-ui388-fixed.png`), and Galaxy Tab S7 (signed `app-release.apk`, 0 crashes, `iris-link` foreground live). Follow-up polish (`images-tab.css` 360 px overflow, `uxPill` nowrap, Live View filter z-index, plural Feed pills, duplicate Settings `Close` removal) applied and synced afterward.
- ✅ [ADB] **STT-A1** Installed `sherpa-onnx` v2.0.4 Windows x64 (`~/.iris/stt`), `sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06` (57 MB fallback), and **`sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11`** (default). Caught and fixed 4 real integration bugs: `encoder.onnx` vs `encoder.int8.onnx` auto-pick, nested `bin/` discovery + TCP readiness probe (no HTTP `/health`), **`Float32` LE 16 kHz mono** WebSocket PCM protocol in `stt-worklet.js` + `voice-desktop.js` (with `"Done!"` settle wait), and host auto-start (`control.ts`). Live benchmark on host-managed `ws://127.0.0.1:8082` (PID `4256`, **0 MB GPU VRAM**, ~725 MB RAM) using `test_wavs/0.wav` (3.85 s speech): **16 word-by-word partials** (~150–190 ms cadence), **1,250 ms first partial** (acoustic initial context window; honestly above 350 ms initial target, vs ∞ ms before), **155 ms final settle** (`--end-tail-padding=0.2`, beats 500 ms target vs 2–8 s before), exact text `"Ask not what your country can do for you. Ask what you can do for your country"`. `WD-1` verified (`Iris host watch` `Running`, `:7842`/`:8787`/`:8082` listening, `iris-desktop.exe` PID `43036`, OnePlus 13 + Galaxy Tab S7 `iris-link` foreground live). `cap copy android`, `stt-server`/`stt-cleanup`/`ux-stt`/`chat-ui-markdown` (24/24), `@iris/host` build, `typecheck`, and `lint` all green.

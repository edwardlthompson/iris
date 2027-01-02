# Iris gap list

Checked 2027-01-01. "Iris" here means the Iris product: the host (`packages/host`), the phone app (`apps/phone`) and the desktop app. Inspiration sources are the registry in [INSPIRATION.md](INSPIRATION.md), now 276 parsed repos, plus the proprietary section 15.

## Rules

- Copyleft, unlicensed and undetected-licence repos are reference only. Reimplement from the idea; do not copy code.
- MIT, Apache-2.0 and BSD code may be adapted only with a pinned commit SHA and a NOTICE entry.
- Proprietary apps are feature reference only. No copied code, text, screenshots or assets.

## How it was checked

Iris side: file reads and pattern searches over the host, phone and Android code on 2027-01-01. "Gap" means no code path was found. "Partial" means the pieces exist but one step is missing. Open-source licence, archive state, push date and description come from the GitHub API on 2027-01-01. Proprietary claims come from changelog pages read by hand or from search snippets; section 4 gives the coverage.

## 1. Gap table

| Capability | Who does it | Iris today (evidence) | Status | Notes |
| --- | --- | --- | --- | --- |
| Git events fire triggers (push, commit, CI failure) | Devin GitHub triggers with path filters (May 29 2026); Cursor GitHub triggers, including finished workflow runs (Jun 18 2026) | Consumer exists (`triggers/routines.ts` lines 426-435). Manual injection only (`control-bot-extras.ts` lines 1329-1331). GitHub any, PR, issue and mention triggers exist (`triggers/routine-runner.ts`). | Gap: no producer | The consumer matches the event name inside the event text. |
| CI follow-through on an open PR | Cursor: the agent keeps a PR moving by fixing CI and answering bot comments (Aug 19 2026); `/babysit` works a PR until merge-ready (Jun 17 2026). Copilot: fix with Copilot from PR review comments (Jul 17 2026). | `next-actions.ts` reads the latest run (lines 199-223) and offers a one-tap "Fix failing CI" prompt (lines 50-57). Nothing watches the PR or loops. | Gap: no loop | The chip's prompt asks for a push, so every push needs approval in a loop. |
| Issue-tracker triggers (Jira, Linear) | Devin: assigning or mentioning Devin in Jira starts a session (Sep 30 2026); Linear automations filter by project (Jun 17 2026) | Jira: one search function (`connectors/enterprise-tasks.ts`). Linear: GraphQL client with no webhook or assignee handling (`connectors/linear.ts`). `routines.ts` has no tracker kind. | Gap | See "Found while checking". |
| Spec-driven planning: requirements, design and tasks, each approved | Kiro: spec sessions turn a spec into an actionable task list (VS Code extension 1.5.0, Nov 19 2026). Open source: github/spec-kit and Fission-AI/OpenSpec (both MIT). | `plan-mode.ts` is a read-only brainstorm that appends approved steps to BUILD_PLAN.md. No requirements, design or tasks files in host source. | Gap | Would give each Build Plan row an approved spec to check against. |
| Review before a PR, with findings you can act on | Kiro reviewer preview: reviews before a PR and lets you act on each finding from chat (Dec 1 2026). Cursor Bugbot: a /review before pushing, and a duplicate review is skipped when the PR opens (Jun 10 2026). | The `bugbot_review` command reviews the working diff on request and returns text (`control-code-extras.ts` lines 409-437). The prompt and parser are in `bugbot-review.ts`. | Partial | No fix button, no re-review after a fix, and it does not run on a PR. |
| Meeting capture from audio | Meetily (MIT): on-device transcription and speaker diarization. Wispr Flow (proprietary): meeting summaries. | `meeting-recorder.js` is a transcript text box. `meeting-notes.ts` summarises pasted text and extracts action items. No audio capture in the meeting path. | Gap: capture only | Needs a consent prompt and a local-only default. |
| Rewind and checkpoints on the phone | Kiro: restore a checkpoint while reviewing changes (Nov 19 2026) | Per-turn Rewind button (`chat-ui.js` lines 89-90). Checkpoint sheet with Revert (`boot.js`, around line 3884). Diff review with rewind (`diff-sheet.js`). | Exists | Not a gap. Strengthen: show what a rewind will change before it runs. |
| Parallel background subagents and worktrees | Cursor: /in-cloud subagents, each on its own VM (Jun 17 2026) | `pool-subagent-background.ts` (background spawns persisted to `subagents.json`). `pool-worktree.ts`, `bot-worktree.ts` and `pool-best-of-n.ts` use worktrees. | Exists | Not a gap. Strengthen: a per-child status view. |
| Phone alerts for waiting on you, and for CI finished | Copilot: live alerts for remote CLI runs, including waiting for input (Jul 8 2026). Cursor: iOS lock-screen status and push alerts (Jun 29 2026). | `IrisLinkService.java` has link, turn and approval notification IDs (7001-7003). Correction (2027-01-01): Android already raises alerts for `tool_approval` (approvals and questions) and `needs_you`, so waiting-on-you alerts exist. The missing piece was CI-finished, added under GAP-09 (host side; device check pending). | Partial | Approval, question and turn alerts exist; CI-finished added under GAP-09. |
| Scheduled security scans that post to a PR | Cursor Security Review: one comment per PR about exploitable bugs (Sep 23 2026). Devin: scan schedules with incremental threat-model scans (Nov 2 2026). | Schedule triggers exist (`routines.ts`, cron and timezone). A pattern search found no security-scan or threat-model routine in host source. | Partial | Needs a routine template and a PR comment step. |
| Post-deploy health watch with a revert proposal | Cursor Rollouts: a monitoring plan on each PR, and it can open a revert PR (Sep 23 2026) | Watch triggers check a URL, selector or JSON path (`triggers/watch-page.ts`). No deploy-health logic found. | Partial | A revert proposal needs approval. |
| Remote worker machines for long runs | Cursor self-hosted machines, with team worker pools (Sep 2 2026). Devin Outposts, run in your own environment (Jul 22 2026). | Runs execute on the host PC. A pattern search found no remote-worker, outpost or remote-runner code. | Gap: design decision | Conflicts with the PC-first design. |
| Team steering from Slack or PR threads, mid-run | Cursor: teammates steer cloud agents from Slack and PRs (Dec 7 2026). Devin: Slack user-group mention triggers (Sep 16 2026). | Inbound channels parse Telegram, Discord, Slack, WhatsApp, Signal and iMessage payloads (`inbound-channels.ts`). Not checked whether a mention starts a run. | Unverified | Owner-only product, so low priority. |

### Found while checking

- `pollExternalRoutineSources` (`connectors/smtp-and-pollers.ts` line 82) is defined, but nothing calls it. It would queue Slack and Linear items as `webhook` events (lines 88-92). Webhook routines take every queued webhook event with no source filter (`triggers/routines.ts` lines 426-434). Nothing queues Slack or Linear items today, because nothing calls the poller. Fix this before any Linear or Slack trigger goes live.
- `git` trigger events have a consumer (`triggers/routines.ts` lines 426-435) and a manual injection path (`control-bot-extras.ts` lines 1329-1331). Nothing produces push, commit or CI-failure events.
- The "Fix failing CI" next-action (`next-actions.ts` lines 50-57) is a one-tap prompt, not a loop. Its prompt asks for a push, so a loop needs phone approval before every push.

## 2. Top 10 to add (ranked)

Ranking: user-visible value for Build Plan and phone work first; cheap finishes before new builds; the last item needs a design decision first.

| # | Feature | Gap row | Iris files | Size | Guardrails |
| --- | --- | --- | --- | --- | --- |
| 1 | Git event producers: push, commit and CI-failure events feed the existing git trigger | Git events | `triggers/routines.ts`, `triggers/webhook-server.ts` (queue), `github-connector.ts` | S-M | Dedupe by commit SHA. Put the event name in the event text, which the consumer matches. Respect rate limits. |
| 2 | CI follow-through loop: watch an open PR, fix failing checks, stop at green | CI follow-through | `next-actions.ts`, `pr-review-comments.ts`, the routine runner | L | Phone approval before every push. A cap on attempts per PR. Never merge. Stop when checks pass. |
| 3 | Spec-driven planning gates: requirements, design and tasks, each approved on the phone; approved tasks go to BUILD_PLAN.md | Spec-driven planning | `plan-mode.ts`, `plan-handoff.ts` | L | Each stage needs approval. Tasks carry checkable acceptance lines. |
| 4 | Fix-and-recheck for the reviewer: one-tap fix per finding, then re-review | Review before a PR | `control-code-extras.ts` (`bugbot_review`), `bugbot-review.ts` | M | The review stays read-only. Fixes follow the normal approval path. |
| 5 | Jira and Linear assignment or mention triggers | Issue-tracker triggers | `connectors/enterprise-tasks.ts`, `connectors/linear.ts`, `triggers/routines.ts` (new kind) | M | Fix the shared webhook queue first (see "Found while checking"). |
| 6 | Scheduled security scan that posts findings to a PR | Security scans | `triggers/routines.ts`, `bugbot-review.ts`, `pr-review-comments.ts` | S-M | A cost cap per scan. Posting needs approval. |
| 7 | Post-deploy watch that proposes a revert on regression | Post-deploy watch | `triggers/watch-page.ts`, `triggers/routines.ts` | M | Never revert without approval. |
| 8 | Meeting audio capture with local transcription | Meeting capture | `meeting-recorder.js`, `meeting-notes.ts` | L | Consent prompt. Local-only by default. Delete audio after transcription unless the owner keeps it. |
| 9 | Phone alerts for waiting on you, and for CI finished | Phone alerts | `IrisLinkService.java`, host notification code | S | Reuse the snooze and mute actions that schedules already have. |
| 10 | Remote worker machine for long runs (decide first) | Remote workers | New; conflicts with the PC-first design | L | Decide the design before any build. Review pairing and auth first. |

## 3. Strengthen list

Existing Iris features, each with good code or ideas in a similar project. Licence status comes from the GitHub API.

| Iris feature | Good code or ideas | Licence and status | What to strengthen |
| --- | --- | --- | --- |
| Bugbot reviewer (`bugbot-review.ts`) | The-PR-Agent/pr-agent (qodo-ai/pr-agent now resolves here) | MIT; Watch | Command structure and comment posting. Skip a duplicate review when the same diff opens as a PR (a Cursor Bugbot idea, Jun 10 2026). |
| Meeting notes (`meeting-notes.ts`, `meeting-recorder.js`) | Zackriya-Solutions/meetily | MIT; Watch | The local transcription and diarization flow. |
| Plan mode (`plan-mode.ts`, `plan-handoff.ts`) | github/spec-kit; Fission-AI/OpenSpec | MIT; Watch | Spec templates and change-proposal folders. |
| Phone voice (`voice-realtime.js`, `voice-desktop.js`) | k2-fsa/sherpa-onnx; KoljaB/RealtimeSTT | Apache-2.0; both already in the registry | An offline speech-to-text path with voice activity detection. moonshine-ai/moonshine is also listed, but GitHub reports no licence for it; check its LICENSE file before any reuse. |
| Rewind and checkpoints (`checkpoints.ts`, `chat-ui.js`, `diff-sheet.js`) | No open-source match in the registry. Kiro is a proprietary reference. | Reference only | Preview what a rewind changes. Per-hunk revert. |
| Background subagents and worktrees (`pool-subagent-background.ts`, `pool-worktree.ts`) | getpaseo/paseo (Apache-2.0 per the competitive ledger in `docs/PRODUCT_WORK_ORDER.md`, Appendix E; re-check before reuse) | Apache-2.0; ledger | A per-child status view and worktree lifecycle ideas. |
| Routines and watch triggers (`routines.ts`, `triggers/watch-page.ts`) | huginn/huginn | MIT; Reference (Ruby: reimplement, do not copy) | Watch-then-act chaining and a clearer run log. |
| Knowledge base and search (`hybrid-search.ts`, `bot-kb.ts`) | docling-project/docling; Mintplex-Labs/anything-llm | MIT; Reference | Parse-then-chunk ingestion, and workspace and upload ideas. |
| PR review comments (`pr-review-comments.ts`) | The-PR-Agent/pr-agent; Copilot's fix-with action (proprietary, reference only) | MIT; Watch | A fix-from-comment action. |
| Phone alerts (`IrisLinkService.java`) | Cursor's iOS lock-screen status (proprietary, reference only) | Reference | A lock-screen status line for a running task. |
| Inbound channels (`inbound-channels.ts`) | openclaw/openclaw | MIT; Reference (repo description only so far) | Channel-to-run routing ideas, after reading its channel docs. |
| Skills (`skill-loader.ts`) | ComposioHQ/composio; Devin's playbook-to-skill migration (proprietary, reference only) | MIT; Reference | Tool search for large catalogues, and shared skill libraries. |
| Evals (`eval-suite.ts`) | Cursor Agent SDK evals (proprietary, reference only) | Reference | Gate agent changes with evals in CI. |

## 4. Proprietary changelog coverage

- Cursor: changelog entries from Dec 7 2026 back to Jun 3 2026 (six pages). Older entries were not read.
- Kiro: entries from Dec 24 2026 back to Nov 19 2026 (six listing pages). Older 2026 entries were not read.
- Devin: 2026 release notes, full year.
- GitHub Copilot, Claude Code, ChatGPT scheduled tasks, Gemini scheduled actions, Windsurf, LM Studio, Amp, Superwhisper and Wispr Flow: search snippets only, as listed in the proprietary section of [INSPIRATION.md](INSPIRATION.md). Dates from third-party sources are marked there.

## 5. Open questions

- Should the Slack and Linear poller be started, and if so, with a source tag on each item?
- Is a remote worker machine in scope? It conflicts with the PC-first design.
- Does a Slack mention start a run? Not verified.
- Which Build Plan rows should the spec gates (item 3) cover first?
- The registry scanner reads GitHub repos only. The proprietary section is not scanned; a changelog feed would be a separate change.

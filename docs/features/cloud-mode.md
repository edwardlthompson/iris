# Feature: Cloud Mode (Pure API)

## Pitch

When the Iris host on the PC is unreachable, the phone, PWA and desktop can keep working by calling cloud
APIs directly. The user chooses the mode. Iris never switches to cloud by itself unless the user has chosen Auto
and confirmed it.

## Modes

| Mode  | Badge       | Behaviour                                                                 |
| ----- | ----------- | ------------------------------------------------------------------------- |
| Local | green PC HOST | PC host only. Never uses cloud agents or cloud APIs. **Default.**       |
| Cloud | warning CLOUD MODE | Always cloud paths. Bills the user's cloud accounts.               |
| Auto  | amber AUTO  | Local while the host is reachable. Asks before switching to cloud.        |

## Status

The pure model is in `apps/phone/www/cloud-mode-model.js`. It is done and tested.

- Mode values and the default (Local). Unknown or missing values fall back to Local, so a fresh install never starts in Cloud.
- Confirmation rules: entering Cloud or Auto from Local always asks. Moving between Cloud and Auto asks only when "confirm every time" is on.
- Badge text and tone for the header pill.
- Persistence: `loadCloudMode(storage)` and `saveCloudMode(storage, mode)` use the `iris.cloudMode` key in `localStorage`. Boot loads the saved mode through `apps/phone/www/boot.js`. Storage errors fall back to Local.

Routing, budget and images are built on the host and the phone (BUILD_PLAN #28 to #31):

- In Cloud mode each prompt and each picture request carries `cloudMode: "cloud"` and, when a daily cap is set, `cloudDailyCapUsd`. Scheduled runs take the same path when their job's **Run on cloud** setting is on (#27). The host keeps the cap the phone last sent, because a scheduled run has no phone (`cloud-cap.json`).
- The host ranks the pool cloud paths by AA score and by the coding or chat capability the prompt needs, skips any path over the remaining budget, and locks the chat to one path (`lockCloudRoute` and `chooseCloudForPrompt` in `packages/host/src/cloud-route.ts`). A chat's first prompt picks the path, and the chat stays on it until the mode changes or the host restarts (`CloudChatPaths`). A locked prompt has no failover. When the chat's path has no quota left, cannot do the prompt's work, or costs more than today's budget left, that prompt stops and says why. The chat does not switch to another path by itself.
- Pool spend is kept per local day, per month and per path in `pool-spend.json` in the Iris home folder (`IRIS_HOME`, or `~/.iris`). The day and the month are the host's local calendar. Cloud pictures are recorded in the same ledger, so they count toward Cloud today and the monthly total.
- The daily cap is a phone setting (`iris.cloudDailyCapUsd`), and 0 means no cap. At 80% of the cap a notice appears in the Costs sheet and under the header, with a Switch to Local button. At the cap, cloud prompts and pictures stop until the day resets at local midnight.
- In Cloud mode a picture runs on a cloud engine only. A named local engine is refused, and with no cloud engine keyed the reply says so and nothing runs.

Cloud coding (#25, #32, done 2026-12-12): in Cloud mode a coding prompt (a code category, not a hand-picked model) on a chat whose repo has a GitHub origin runs as a cloud agent, when a coding agent is set up. `packages/adapter-cloud` launches the GitHub repo task and polls its status through three APIs: the Cursor v0 Cloud Agents API, the Claude Managed Agents sessions API, and the Antigravity agent through the Gemini API interactions endpoint (preview; see `docs/DECISIONS.md` CM-10). The host job (`packages/host/src/cloud-coding.ts`) launches through the matching adapter, polls until the run finishes, stops, fails or goes idle, and posts the result into the chat. A Claude model runs in the Claude session, a Gemini model in the Antigravity agent, and any other model in Cursor's Cloud Agent. With no agent set up, the prompt keeps its pool path. Coding runs ask the phone the same way as repo commands (Ask, Auto and Ultra ask; Turbo does not), and a denial launches nothing. Stop ends the host's wait, and the run keeps going at the vendor. Keys are read on the PC from `~/.iris/cloud-coding.env` or the environment. Fetch is injected, so the tests use a fake. Every adapter refuses a non-GitHub repo before any request, and the host refuses a repo without a GitHub origin before any request. None of the three has been checked against a live account. Known gaps: Claude's status reports only `idle`, so a Claude run is posted as waiting, not as finished, and no session text is read (the adapter has no events call). A cloud run reports no cost, so it is not counted in the pool ledger; only the spent-cap check applies to it. A run is not recovered after a host restart.

Not built yet (open row **#117** in `BUILD_PLAN.md`): encrypted PC → Android key mirroring (Android Keystore, wiped on explicit Disconnect/Unpair), direct phone-side calls to `direct-chat.ts`/cloud image/cloud coding APIs when the PC is offline, live wire verification of `packages/adapter-cloud`, and the first-cloud-run cost warning. *(Supersedes the 2026-12-12 PC-only key call — see `docs/DECISIONS.md` `CO-1`.)* A queue for scheduled runs while the PC is off (#27) remains declined unless promoted later.

## Acceptance criteria

- Default mode is Local. A fresh install never starts in Cloud.
- Cloud and Auto require confirmation when entered from Local.
- The active mode is visible at all times.
- In Cloud mode, a new prompt, chat message, schedule job or image request is routed by the existing classifier to the best-ranked cloud path (AA score, API capabilities, remaining budget).
- A chosen cloud path stays locked for that work item until the user switches or the work ends.
- Per-path usage is visible, and near-exhaustion shows a notice that lets the user stop and move on.
- With the host offline, a coding prompt against a GitHub repo, a chat, a schedule bot and an image request each complete through a cloud path.
- A cost warning shows before the first cloud run of a session.

## Status against the criteria

- Met: 1 (default Local), 2 (Cloud and Auto ask first), 3 (the header pill shows the mode), 6 (per-path meters; the near-cap notice with Switch to Local).
- Partly met: 4. Prompts and pictures reach cloud paths through the host, and the router picks by AA score and capability. A schedule job reaches a cloud path only when its own Run on cloud setting is on (#27). The setting is per job and off by default, so turning Cloud mode on does not move existing schedules.
- Met for chats and scheduled threads: 5. The work item is the chat, or a schedule's thread. Its path holds until the mode changes, the job's setting is switched off, or the host restarts, with no failover inside a prompt and no switch between paths. A picture has no chat, so it picks afresh.
- Superseded (2026-12-20, `CO-1`): 7. Owner approved encrypted PC → Android key mirroring so phone-direct cloud chat, images, and cloud coding agents run even when the PC loses power or internet (tracked in `BUILD_PLAN.md` **#117**).
- Not met: 8. No cost warning is shown before the first cloud run (tracked in `BUILD_PLAN.md` **#117**).

## Judgment calls (2026-12-12)

Each call was made for the app's purpose: connect a programmer to every agent they have, and spend their tokens and money well, on their own PC.

- **Pictures share the spend ledger.** Cloud pictures count toward Cloud today and the monthly pool total, so the total is true. The monthly cap is checked where it already is, on the LiteLLM pool path, so picture spend counts against it there. Pictures get no separate monthly gate: the direct Venice path is governed by the live Venice balance, as text is.
- **A cap of zero is no cap.** The phone's "No cap" choice sends no cap, and the host treats 0 the same way, so a zero cap never blocks a prompt.
- **The day and the month are the host's local calendar, not UTC.** The host runs on the user's own PC, and a UTC day would end at 8 pm for a user at UTC-4. The first read after this change may reset today's and this month's totals once, if the stored UTC keys differ.
- **One cloud path per chat (criterion 5).** A chat's first prompt picks the best path for its category, and the chat stays on that path until the mode changes or the host restarts. A locked path that cannot take a prompt stops that prompt and says why; no other path is swapped in, as the out-of-scope rule requires. A hand-picked model moves the chat to that path. A picture has no chat, so each one picks afresh.
- **Provider keys mirror encrypted to paired Android devices (`CO-1`, 2026-12-20).** Supersedes the 2026-12-12 PC-only key rule. Keys are pushed only over the paired encrypted channel, sealed in Android Keystore (never plain `localStorage`, never logged), used only when the PC host is unreachable (or Cloud mode is selected), and wiped automatically on explicit Disconnect/Unpair.
- **Scheduled runs carry their own setting, default off (#27).** Run on cloud is saved with the job, so existing schedules run exactly as before. A scheduled run has no phone, so its cap is the last one the phone sent to this PC (`cloud-cap.json`), and a PC never sent a cap refuses the run and says so. A cloud run makes no call outside its path: no fallback, no triage, no local model.

Known gaps, not changed here:

- In Local mode, an automatic picture can use a cloud engine when a cloud key is set and no local engine is up. `packages/host/src/image-runner.ts` ranks cloud engines alongside local ones, and the phone sends no cloud field in Local mode, so the host cannot tell Local from an older client. The spec says Local never uses cloud APIs. The fix has to go out from the phone and the other clients together.
- The monthly cap is not checked on the direct Venice path, for text or pictures.

## Out of Scope

- Full local tool parity (arbitrary shell, local filesystem) in Cloud mode.
- Automatic workspace sync or live editing of local files.
- Running a second Iris host anywhere.
- Automatic failover between cloud paths while a work item is locked.
- Cloud products beyond the providers already used or easily added for coding, chat and image.

## Smoke scenario

1. Fresh install (no `iris.cloudMode` key): the header pill reads PC HOST, and no cloud call is made.
2. Pick Cloud from the mode control: a confirmation appears before the mode changes.
3. Reload the app: the saved mode loads through `boot.js`. If storage throws, the app falls back to Local.
4. With a daily cap set in the Costs sheet, the notice appears under the header once today's cloud spend passes 80% of the cap. The rule is tested in `cloud-budget-model.test.ts`. A live run needs a funded cloud key, so run this step only with a test key.

## Container map

| Layer | Path |
|-------|------|
| Pure mode model (default, cleaning, confirmation, badge, persistence, cloud request fields) | `apps/phone/www/cloud-mode-model.js` |
| Boot load of the saved mode, prompt and picture fields, cap banner | `apps/phone/www/boot.js` |
| Budget meters, daily cap and notice (pure) | `apps/phone/www/cloud-budget-model.js` |
| Costs sheet, Budget section (Cloud today, cap buttons) | `apps/phone/www/costs-sheet.js` |
| Host route lock | `packages/host/src/cloud-route.ts`, `packages/host/src/route-prompt.ts`, `packages/host/src/control.ts` |
| Host cloud path ranking | `packages/host/src/cloud-rank.ts` |
| Host pool spend by local day and path | `packages/host/src/pool-spend-day.ts`, `packages/host/src/pool-runtime.ts` |
| Host cloud image engines, cap and spend | `packages/host/src/image-service.ts` |
| Tests | `apps/phone/src/cloud-mode-model.test.ts`, `apps/phone/src/cloud-budget-model.test.ts` |
| Cloud coding adapters (Cursor, Claude, Antigravity) | `packages/adapter-cloud/src/` |
| Host cloud coding job: launch, poll, result, approval, GitHub check, keys, routing | `packages/host/src/cloud-coding.ts`, `packages/host/src/cloud-route.ts` (`isCodingCategory`), `packages/host/src/control.ts` (Cloud-mode prompt flow) |
| Scheduled cloud choice and the cap the phone last sent (#27) | `packages/host/src/cloud-schedule.ts` |
| Schedule setting, saved with the job (#27) | `packages/host/src/bots-schedules.ts`, `packages/host/src/schedule-runner.ts`, `apps/phone/www/bots-tab-form.js`, `apps/phone/www/bots-tab.js` |

## Tests

Automated: yes

- `apps/phone/src/cloud-mode-model.test.ts`: default, mode cleaning, confirmation rules, badge, hint, persistence (including storage that throws), and the prompt and picture request fields.
- `apps/phone/src/cloud-budget-model.test.ts`: daily cap storage, spend state, per-path meters, the stop-and-switch notice, the Cloud today section, and the wiring in `boot.js` and `index.html`.
- `packages/host/src/cloud-route.test.ts`: path choice (AA score, coding need, quota, budget); the chat lock (`chooseCloudForPrompt`: a locked path is kept, a prompt stops with the reason when the path cannot run, and a hand pick moves the chat); `CloudChatPaths` (bounded, and reset on a mode change); the route lock (no rungs, so no failover); and nothing funded.
- `packages/host/src/pool-spend-day.test.ts`: day and month totals, per-path rows, the cap remaining (a cap of zero counts as no cap), and the local calendar (a day and a month end at local midnight, not UTC).
- `packages/host/src/image-service.test.ts`: cloud engines in the gallery, Cloud-mode picture routing and refusals, the daily cap (no cap and a zero cap both allow), and cloud picture spend.
- `apps/phone/src/chat-ui-markdown.test.ts`: the Android bundle copies match `www` for the shell files.
- `packages/host/src/cloud-schedule.test.ts`: the cap the phone last sent (read, kept, no cap, a cap of zero or a non-number as no cap, a non-Cloud message ignored), and the scheduled choice (refused with no cap, a path with room, never a local model, the lock keeps the first pick, a spent cap refused, a local-only bot refused, a pinned cloud model honoured, refused while the models are not loaded).
- `packages/host/src/schedule-run-on-cloud.test.ts`: the setting (off by default, saved, kept, turned off), a run with it off (no cloud path, no cloud input read), a run with it on (takes its path, stops at the cap, refuses with no cap, refuses a local-only bot, a plain prompt and a repo worktree on the cloud model, and switching it off releases the lock).
- `packages/host/src/bot-run-cloud-path.test.ts`: a cloud path answers alone, and a refused path stops the run with no fallback to Venice, Codex, Ollama or another model.
- `apps/phone/src/bots-run-on-cloud.test.ts`: the form checkbox (off for a new job, on for a saved one, off for an older one) and the save bundle (sends the setting, and no schedule for a manual bot).

## Fallback validation

```
cd apps/phone && npx vitest run src/cloud-mode-model.test.ts src/cloud-budget-model.test.ts src/chat-ui-markdown.test.ts && cd ../..
cd apps/phone && npx vitest run src/bots-run-on-cloud.test.ts src/bots-save.test.ts && cd ../..
cd packages/host && npx vitest run src/cloud-route.test.ts src/cloud-coding.test.ts src/pool-spend-day.test.ts src/image-service.test.ts && cd ../..
cd packages/host && npx vitest run src/cloud-schedule.test.ts src/schedule-run-on-cloud.test.ts src/bot-run-cloud-path.test.ts && cd ../..
cd packages/adapter-cloud && ../../node_modules/.bin/vitest run && cd ../..
npx tsc --noEmit -p packages/host/tsconfig.json
bash scripts/check-feature-specs.sh
```

## Cloud coding tests

Automated: yes

- `packages/host/src/cloud-coding.test.ts`: the launch of each vendor (the cursor, claude and antigravity bodies), the polling (finished with a summary and PR, the wait limit, idle as waiting, a vendor failure and stop, a failed read, a refused launch that does not show the key, and Stop), the chat post for each outcome, the approval (Ask denies and launches nothing, Ask allows, Turbo does not ask, Auto and Ultra ask), the GitHub-only rule (the URL forms, a local repo, a repo with no origin and a GitLab origin, with real git), the daily cap, the key file and environment, and the routing of a model to its agent.

## Cloud coding adapters tests

Automated: yes

- `packages/adapter-cloud/src/cursor-agents.test.ts`: launch body and Basic auth, status mapping, summary and PR link, GitHub-only repo check.
- `packages/adapter-cloud/src/claude-sessions.test.ts`: create headers (beta and version), first message, status mapping, validation before any request.
- `packages/adapter-cloud/src/antigravity-interactions.test.ts`: launch body and headers (repository source, agent id, model config), status mapping for every state, a non-2xx reply raises an error that does not include the key, refusals before any request, and the base URL.
- `packages/adapter-cloud/src/no-local-access.test.ts`: no adapter source imports a shell, filesystem or socket module, or runs a command (BUILD_PLAN #32).

Fallback validation:

```
cd packages/adapter-cloud && ../../node_modules/.bin/vitest run && cd ../..
```

# Iris rules

These rules came out of the bug hunt of 2026-12-23. Each one states something that must always be true, the incident
that showed it was not true, and the test files that enforce it. The rules-coverage test (R-11) checks that every rule
has a test that names it, that every test citation names a rule here, and that every test file a rule lists exists.

How to read a rule:

- **Rule**: a property that must hold.
- **Why**: the incident. Keep it, so a future change knows what it must not reintroduce.
- **Enforced by**: test files. Each file's header names the rule it enforces.
- **Decision**: a question the rule left open, and the choice made, with its reason. Where the owner chose, it says so.
- **Open gap**: a known violation. Its test uses `it.fails`: it passes while the gap is open and fails once the gap is
  fixed. Then change `it.fails` to `it`, so the rule is enforced. None is open on 2026-12-23.

## Tested rules

### R-01 — Liveness comes from the run streams

- **Rule**: a run is live when its stream file was written in the last 30 minutes and its last event is not `end`
  (`liveStreamRuns` in `live-runs.ts`). A stop or restart decision must use it, not the in-flight registry alone. The
  phone's host restart refuses while a run is live, unless the phone sends `force`.
- **Why**: on 2026-12-23 the in-flight registry (`inflight-runs.json`) was `{}` during a coding run whose stream was
  still growing. Only the pool route writes the registry, so a coding run never appears in it.
- **Decision**: the registry stays advisory. The phone lists its rows and can dismiss them (`inflight_runs_list`,
  `inflight_run_dismiss`), and no stop or restart decision reads it. The restart check reads the run streams, which the
  coding path and the pool route both write. Registering the coding path too would change the coding turn's flow
  shortly before a host restart, and the stream check already covers the restart (2026-12-23).
- **Enforced by**: `live-runs.test.ts`, `inflight-live-run.test.ts`, `control-host-restart.test.ts`.
- **Trade-off**: a run whose stream stops without an `end` event (for example, after a crash) blocks a restart for up to
  30 minutes. The owner can send `force` to restart sooner. The window is deliberate: it errs toward not stopping.

### R-02 — A safety-state file error is never silent, and an unreadable file is never erased

- **Rule**: a failed read or write of state is logged. An unreadable file is renamed aside as
  `<name>.unreadable-<ms>-<hex>` before the caller continues (`state-file.ts`, `readStateFile`). If it cannot be renamed
  aside, the caller stops rather than writing over it. Every module that writes a file reads its state through
  `readStateFile`, or is listed in `NOT_STATE_READS` in `state-file.test.ts` with the reason its empty read cannot erase
  anything.
- **Why**: several readers treated a parse failure as an empty list and then wrote the file back. The next save erased
  the owner's bots, routines, paired devices, connector settings or run records. Failed writes to the in-flight registry
  and to the checkpoint list were dropped without a word.
- **Decision**: a read that feeds a later write is converted. The exemptions are reads that cannot feed one: caches (the
  Venice model list), logs (the error, prompt-failure and telemetry logs, and the decision log), folder listings, a parser
  of pasted text, the Thunderbird mail database, and the preference and secrets readers whose writes use a strict reader
  that throws (2026-12-23).
- **Enforced by**: `silent-writes.test.ts`, `corrupt-state-kept.test.ts`, `state-file.test.ts`,
  `owner-files-kept-aside.test.ts`, `inflight-live-run.test.ts`.

### R-03 — A rewind or snap-back keeps the work it discards

- **Rule**: before a rewind or snap-back discards working-tree changes, the tracked changes (and, for a snap-back, the
  untracked files) are saved to `refs/iris/recovery/<ms>-<sha>`. A rewind names that ref in its reply.
- **Why**: rewind and snap-back deleted uncommitted edits, including an owner's untracked notes file, with no copy.
- **Enforced by**: `checkpoint-recovery.test.ts`.

### R-04 — A snap-back never deletes git-ignored files

- **Rule**: a restore deletes only files that git tracks or would track. Ignored files, such as `.env` and
  `node_modules`, are left alone.
- **Why**: a snap-back must never reach secrets or dependency folders.
- **Enforced by**: `checkpoint-recovery.test.ts`.

### R-05 — Every state path follows IRIS_HOME

- **Rule**: each path under the Iris home folder is built with `irisHome()` (`iris-home.ts`), which honours `IRIS_HOME`.
- **Why**: 18 sites ignored `IRIS_HOME`, so test runs and alternate installs wrote into the owner's real folder.
- **Enforced by**: `iris-home-routing.test.ts`.

### R-06 — Saved owner text over 4,000 characters is refused, never cut

- **Rule**: bot instructions, schedule prompts, custom mode instructions and `.irisbot.json` bundles over 4,000
  characters are refused, with the length and the limit in the message. A bundle is checked whole before anything is
  saved, so a refusal never leaves a half-import. Text sent to a model API may still be cut, and the test lists those
  files.
- **Why**: the host silently cut saved instructions at 4,000 characters, so the owner's text changed with no notice.
- **Enforced by**: `bot-prompt-cap.test.ts`, `bot-bundle-limit.test.ts`.

### R-07 — Every leg reason has its own sentence

- **Rule**: each `LegAuthReason` has a specific sentence in `no-leg-detail.ts`. The bare line "not ready." is never shown.
- **Why**: a leg that was not installed showed "Probe: not ready.", so the owner could not tell what to do.
- **Enforced by**: `leg-reason-text.test.ts`, `no-leg-detail.test.ts`.

### R-08 — An overwrite keeps the bytes it replaces

- **Rule**: before a write replaces an existing file, its exact bytes are written to `IRIS_HOME/write-backups/`, and the
  reply names that path. If that copy cannot be written, the overwrite is refused and the file is left as it was. The
  newest 20 copies of each file are kept, and older copies of that same file are removed (`BACKUP_COPIES_PER_FILE`).
- **Why**: an overwrite in the Continuum Calendar run replaced the original text of `updater.rs`. The file itself was
  the only copy.
- **Decision**: 20 copies per file, and the copies of other files are never touched (2026-12-23). A file rewritten many
  times in one run would otherwise fill the folder, and the newest copies are the ones a recovery needs.
- **Enforced by**: `overwrite-backup.test.ts`.

### R-09 — Edits keep the file's line endings

- **Rule**: an edit matches LF text against a CRLF file, and writes the file's own line endings back.
- **Why**: Windows checkouts use CRLF and models write LF. A failed match sends the model into a whole-file rewrite,
  which is how `updater.rs` was lost. The matchers already handle this; the test keeps it that way.
- **Enforced by**: `edit-line-endings.test.ts`.

### R-10 — A known gap is an `it.fails` test

- **Rule**: a violation that is not fixed yet is written as `it.fails`. The suite stays green while the gap is open and
  turns red when the gap is fixed. Then the test is converted to a plain `it`.
- **Why**: a gap written only in a document is forgotten. A gap written as a failing test is tracked, and the suite says
  when it closes.
- **Enforced by**: `shared-proxy-answer.test.ts`, whose header records the last gap closed this way (R-16).

### R-11 — Rules and tests cite each other

- **Rule**: every rule has a test that cites its ID. Every rule ID cited by a test is defined here. Every test file a
  rule lists exists.
- **Why**: a rule with no test is a wish. A test that cites a missing rule is a dangling reference.
- **Enforced by**: `rules-coverage.test.ts`.

### R-12 — `--help` exits before the host starts

- **Rule**: the help check runs at module level, before `main()` is called, and exits in that branch.
- **Why**: the built CLI started a host daemon for `--help`, which bound the port and wrote state.
- **Enforced by**: `cli-help-before-daemon.test.ts`.

### R-13 — A script reads a name only after assigning it on every path

- **Rule**: a script's local names are assigned before any output path reads them. The test runs the probe script in
  both output modes. It is skipped when no Python 3 is found; set `IRIS_PYTHON` to run it.
- **Why**: `check_local_compute.py` bound `mcp` only in its JSON branch, so the text output raised `UnboundLocalError`.
- **Enforced by**: `python-script.test.ts`.

### R-14 — A claim the guardian blocks is not passed as clean

- **Rule**: after the guardian's one nudge, a success claim that is still blocked ends the turn with an error that names
  the claim ("The guardian did not pass this reply..."). It is never passed as clean. A reply with no blocked claim
  passes with the guardian's note, as before.
- **Why**: the second pass accepted the report with a note appended, and the run ended as "submitted".
- **Decision**: the turn ends with an error, not a hold or an "unverified" mark (2026-12-23). That needs no new screen or
  approval step, and the owner can re-run the turn.
- **Enforced by**: `guardian-and-checkoff.test.ts`.

### R-15 — A build-plan check-off names its evidence

- **Rule**: the nudge to check off completed rows asks, for each row, for its evidence: the command or test that was run
  in this turn, and its result.
- **Why**: the nudge accepted a check-off with no evidence requirement.
- **Enforced by**: `guardian-and-checkoff.test.ts`.

### R-16 — The status snapshot and the bots' status check share one proxy answer

- **Rule**: the proxy's `/v1/models` answer is shared for 10 seconds by the status snapshot (`probePoolStatus`) and the
  bots' check (`probePoolProxy`), through `askProxyModels` in `pool-runtime.ts`. A forced refresh (`fresh`) asks the
  proxy again. Both callers keep their own states and summaries.
- **Why**: the snapshot's probe did not fill the cache that the bots' status check reads, so each bot window probed the
  proxy again, with a cap of 1.5 s.
- **Enforced by**: `shared-proxy-answer.test.ts`.

### R-17 — A refused bot bundle is answered with `bot_bundle_error`

- **Rule**: an over-length bot bundle is refused whole, and the reply is `bot_bundle_error` with the reason. Nothing is
  saved.
- **Why**: no UI read `bot_bundle_error`, so a refused import looked as if nothing had happened.
- **Decision**: the phone gets no screen for bundle replies (2026-12-23). The reply is the protocol message that external
  clients read, and no client in this repo sends or reads bundles. A phone screen would also change the phone's UI
  version. The owner can ask for one later.
- **Enforced by**: `bot-bundle-limit.test.ts`.

### R-18 — A secrets store is never written over while unreadable, and its key is never replaced

- **Rule**: saving or deleting a leg key, or a bot's login, refuses to write while the existing store cannot be read.
  The store file is left in place, and the error names it. The master key file for bot logins is never replaced while
  it exists. A read of an unreadable store is logged and returns nothing, but a write never saves that empty result.
- **Why**: a failed read returned an empty store, so saving one key wrote back a file holding only that key, and every
  other saved key was lost. A master key that could not be used was replaced with a new one, which made every saved bot
  login unreadable.
- **Enforced by**: `secrets-not-erased.test.ts`.

### R-19 — The fallback adversary approves only settled checklist items

- **Rule**: when the Cross-Model Adversary gate runs its deterministic fallback (neither the JEV reviewer nor a pool
  reviewer answered), it judges only the turn's checklist. Each item must be met, or deferred with a blocker note of at
  least eight characters. Every other item is an objection, so a turn is not approved while an item is pending or unmet.
  The fallback reports no visual check, and its item scores are 1 for a settled item and 0 for any other. Its keyword
  scores are never reported as scores or as objections.
- **Why**: a turn that ended with seven checklist items still pending was approved. The fallback suppressed every
  per-item objection, and its receipt showed a score of 0.88 for a pending item. The same heuristic raised visual
  objections from keyword matches, although the screenshot was never read.
- **Decision**: a deferred item needs the blocker note the finish gate asks for under `requireAllMet` (eight characters
  or more). Stub hits still block. The fallback reads every checklist item, not only the first eight that the model path
  reads.
- **Open gap**: after two rounds the dispute cap still approves with items pending, and a fallback receipt still names
  the pool as its reviewer kind. Both are recorded as `it.fails` tests and await the owner's decision. The model path
  still reads only the first eight items and does not read their status.
- **Enforced by**: `adversary-fallback.test.ts`, with the older stub and gate tests in `adversary.test.ts`.

### R-20 — A failing read-only check gets six identical results, not three

- **Rule**: a command that only reads or checks (a verify, test or `--check` run, or a git or gh status query) gets six
  identical failing results before the run stops. Mutating commands keep three. Any write, redirect, inline code, brace
  or write flag makes a command mutating. The third identical result carries a note: record the check as the blocker,
  finish what the request still allows, and report. This sets the retry budget only; `commandGuardReason` still decides
  what may run.
- **Why**: a `--check` that exits 1 because build-plan items were still open counted as a failing loop. Its third identical
  run ended the whole run before the commit that did not depend on it (Continuum Calendar, 2026-12-24).
- **Decision**: six, not unlimited. The step limit and the spend guard still cap a check that keeps failing. The three
  stop paths (the signature counter, the command-error counter and the loop detector) share one limit.
- **Enforced by**: `pool-guard-readonly-check.test.ts`, with the older `pool-guard-repeat.test.ts` and `bot-fail-fast.test.ts`.

## Working rules (not tested)

These apply to any project. They are not testable as written, so they are not numbered.

- Reproduce first: write the test, watch it fail for the reason you expect, then change the code.
- Run the test files that import what you changed, not only the new ones. Search for the module name to find them.
- Check with a second source: read the stream, the file on disk or the store. A report written by the agent is a claim.
- Stop only the processes you started, by PID or task ID. Check for a live run before any stop or restart.
- No test may touch the owner's real home folder. The root test config points `IRIS_HOME` at a temporary folder.
- Record each open gap as an `it.fails` test (R-10), and name the owner's decision in the report.

## Reusing these rules in another project

The rules are patterns, not Iris code. Keep unreadable state aside rather than erasing it (R-02). Log each swallowed
error (R-02). Cap by refusing, never by cutting (R-06). Route every state path through one home-folder helper (R-05).
Keep a copy before any overwrite (R-08). Write gaps as failing tests (R-10). Keep the rules-coverage check (R-11), so
the rules and the tests cannot drift apart.

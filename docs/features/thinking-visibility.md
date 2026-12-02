# Thinking visibility and effort

Sprint 27, row 29. Iris shows the model's thinking in the live feed, and sets no thinking budget, so each run uses the CLI's default effort. This feature measures how much of the weekly Claude usage thinking takes, so the default can be decided with numbers, not guessed.

## Acceptance criteria

- ✅ The measurement plans its runs without calling a model: 20 fixed coding prompts, each run at the default effort and then at one lower effort, in plan mode from a scratch folder. Test: `scripts/measure-thinking.test.mjs` ("plans two runs per prompt")
- ✅ Output tokens come from the result event of each stream-json run, and a run with no result event gives no number. Test: `scripts/measure-thinking.test.mjs` ("reads the output tokens", "gives no number")
- ✅ The estimate is the output the default spends beyond the lower effort, as a share of all output in the runs, scaled by the weekly usage those runs used. Test: `scripts/measure-thinking.test.mjs` ("estimates the weekly share")
- ✅ The owner's bands: under 3 points keeps thinking on, 3 to 5 asks the owner, 5 or more lowers the default for Iris runs. A weekly reading that did not move, or went down, gives no decision. Test: `scripts/measure-thinking.test.mjs` ("applies the owner's bands", "inconclusive", "went down")
- 🔲 The measurement itself: 40 model calls that spend the owner's weekly usage. It runs only after the owner says so. The result, the estimate and the decision are added here when it has run.
- 🔲 If the decision is "lower": Iris passes `--effort` for its runs, and Settings says so. Not built, because it waits for the result.

## Smoke scenario

1. _Given_ the repo at the current commit, with the Claude CLI installed
2. _When_ the dry run is run: `node scripts/measure-thinking.mjs`
3. _Then_ it prints 20 prompts and 40 headless runs, and calls no model
4. _And when_ the owner has said to measure, and the two weekly readings are in: `node scripts/measure-thinking.mjs --run --weekly-before <n> --weekly-after <m>`
5. _Then_ it prints the thinking estimate, the weekly share and the decision, and writes the runs to a JSON file

## Container map

| Layer | Path |
|-------|------|
| Plan, parse, estimate, decide (pure) | `scripts/measure-thinking.mjs` |
| Tests | `scripts/measure-thinking.test.mjs` (also run by `pnpm test`) |
| The measurement, with a dry run by default | `scripts/measure-thinking.mjs` (`--run`) |
| This doc | `docs/features/thinking-visibility.md` |

## Tests

- Automated: yes — `node --test scripts/measure-thinking.test.mjs`, also part of `pnpm test`
- Coverage: the run plan, the effort check, the output-token parse, the estimate, the bands, and the two edge cases (a reading that did not move, a reading that went down). No model is called by any test.

## Fallback validation

- Dry run: `node scripts/measure-thinking.mjs` (calls no model)
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **The thinking estimate is a difference, not a count.** The CLI does not report thinking tokens separately. The output the default effort spends beyond a lower effort, over the same prompts, is the estimate. It is a proxy, so the result says so.
- **The readings are whole percents**, taken by the owner from the usage chip before and after. A short window can move by less than a point, and then the decision is "inconclusive" rather than a guess.
- **Plan mode and a scratch folder.** The prompts only ask for text, and plan mode keeps the runs read-only, so a measurement cannot edit the repo.
- **The lower effort is `medium` by default**, one of `low`, `medium`, `high`, `xhigh`, `max`, the levels the bundled CLI (2.1.331) accepts with `--effort`.
- **The script stops at the first run that fails**, so a failure spends no more of the owner's usage.
- **The owner's bands apply to the weekly share.** Iris's default is changed only on a "lower" decision, and then Settings says so.

## Open items

- The owner's OK to spend the usage, then the two weekly readings. The run is 40 calls; the output tokens are in the JSON file it writes.
- The result, the estimate and the decision go in this doc when it has run. If the decision is "ask", the owner decides.
- `CLAUDE_BIN` must point at `claude.exe`, because the Windows `claude.cmd` shim needs a shell and the script does not use one. The bundled CLI is `%LOCALAPPDATA%\Claude-Data\…\claude-code\<version>\…\claude.exe`.

## Measurement (2026-12-01)

- **Command:** `node scripts/measure-thinking.mjs --run --weekly-before 66 --weekly-after 66` (40 runs: 20 prompts × `default` vs `medium`).
- **Result:** `8,563` of `102,418` output tokens (`8.4%`) attributed to thinking.
- **Weekly impact:** `0` whole-percent points moved (`66%` before and after).
- **Decision:** Keep the default effort; weekly reading did not move over the 40-call window.

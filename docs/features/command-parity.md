# Command parity and slash commands

Sprint 28, rows 31 and 32. The Claude Code commands and the Cursor commands stay in step, and a prompt that starts with `/name` runs that command's text on any leg.

## Acceptance criteria

- ✅ Every Cursor command has a Claude Code counterpart, and every Claude Code command has a Cursor one, except the five Claude-only commands in the allowlist. Test: `scripts/check-command-parity.test.mjs` ("the repo's Claude and Cursor command sets agree")
- ✅ A Claude Code command has front matter that names a description. Test: "a Claude command needs front matter that names a description"
- ✅ A `scripts/` path that a command names must exist. Test: "a scripts/ path that a command names must exist"
- ✅ A prompt that names a command the repo has is expanded to that command's text, with `$ARGUMENTS` replaced, before a leg is chosen. Tests: `packages/host/src/slash-commands.test.ts` ("reads the command name and the user's words", "drops the front matter and puts the user's words where $ARGUMENTS is", "adds the user's words after a command that has no placeholder", "expands only the names the repo has")
- ✅ A command that writes files outside the reply, pushes, or sends code to a second tool waits for the phone's Allow. No answer, or a Deny, means it does not run. Tests: "holds the commands that write files outside the reply, push, or send code to a second tool", "holds update-deps only when it is asked to apply its updates", "declines a command that needs approval when the phone does not allow it", "runs a command that needs approval once the phone allows it"
- ✅ Every command the repo has expands with no placeholder and no front matter left. Test: "expands every command the repo has, with no placeholder or front matter left"
- 🔲 On a device: `/status` runs on a leg, and a gated `/ship` is held until Allow. This needs a phone check after the APK install.

## Command classes

| Class | Commands | What happens |
|-------|----------|--------------|
| Runs at once | Every command not in the next row, for example `status`, `adr`, `plan`, `docs` | The expanded text goes to the leg |
| Waits for Allow | `ship`, `push`, `prerelease`, `upgrade`, `cleanup`, `restore`, `compact`, `resume`, `best-of-n`, `codex-review`, and `update-deps` with `--apply` | The phone shows "Run /ship in <repo>? It can change files or push." Nothing is routed until Allow. The wait is `PHONE_APPROVAL_TIMEOUT_MS` (two minutes), and a timeout is a Deny. |

The list is in `packages/host/src/slash-commands.ts`, the one place to change it.

## Smoke scenario

1. _Given_ Iris is paired, the repo is open, and a leg is available
2. _When_ the phone sends `/status`
3. _Then_ the feed shows the user's words, then the note "Expanded /status from the repo's command file.", and the leg answers with the status report
4. _When_ the phone sends `/ship`
5. _Then_ the phone shows the approval, and nothing is routed until Allow

## Container map

| Layer | Path |
|-------|------|
| Parity check (pure), and its command-line run | `scripts/check-command-parity.mjs` |
| Parity tests (run by `pnpm test`) | `scripts/check-command-parity.test.mjs` |
| The command files | `.claude/commands/`, `.cursor/commands/` |
| Expansion and approval classes (pure) | `packages/host/src/slash-commands.ts` |
| Reading the repo's files, resolving a prompt | `packages/host/src/slash-prompt.ts` |
| Wiring into the prompt path | `packages/host/src/control.ts` (the `prompt` branch) |
| Tests | the test files above |

## Tests

- Automated: yes. `node --test scripts/check-command-parity.test.mjs` (also in `pnpm test`), and `pnpm exec vitest run packages/host/src/slash-commands.test.ts`
- Dry runs: a gated command is tested by its expansion and its approval class. None is run.

## Fallback validation

- Parity: `node scripts/check-command-parity.mjs` (or `pnpm check:commands`). It prints each problem and exits 1 when there is one.
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **`.cursor/commands` is the source of the text.** The Claude Code copies add front matter with a description, and their skill paths point at `.claude/skills/`. Nothing else in the body changed.
- **Approval is by command name.** The rule is one list, in `slash-commands.ts`. It is not read from the body, so a command file cannot opt out.
- **`compact` and `resume` wait for Allow** because they write files (a checkpoint, the BUILD_PLAN sync). `status` is read only and runs at once.
- **No command needs a terminal.** Each one is a prompt, so each one runs on any leg. None is refused.
- **The feed shows the user's words**, with a note that the command was expanded. The leg receives the expanded text.

## Open items

- Cursor's `compact` writes `.cursor-session-state.json`, and the Claude-only `save-state` writes `.agent/session-state.md`. The two duplicate each other. Reconcile them in a follow-up.
- The Claude-only `resume-cloud` and the shared `resume` both describe the Cloud-to-PC handoff. Check that they do not conflict.
- The approval sheet and the gated path have not been used on a device yet.

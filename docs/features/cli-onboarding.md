# CLI onboarding: check, install, sign in

Status: built and unit-tested. The computer side was run for real on the development PC (Install all, sign-in checks, and ACP self-checks). The phone side has unit tests for its rules but has not been run on a device.

## Goal

The phone app's setup sheet does the work for the person. It checks which command-line tools are on the computer, runs the official install commands after the person confirms them, opens a sign-in window for each tool that needs one, and checks each step before the next starts. The person taps "Install all" and then finishes the sign-in windows.

## Acceptance criteria

1. Opening the sheet asks the computer for a fresh check. Each tool shows whether it is installed, its version when a version check is documented, and any warning.
2. "Install all" lists every command and its source on the phone. Nothing runs until the person taps "Install now".
3. Only the catalog's fixed commands can run. A phone cannot send a command, and the host refuses an install request that is not confirmed.
4. Each tool's install is checked on the computer. A tool that did not install shows the end of its output, and the tool's later steps are skipped.
5. Sign-in is checked on the computer: Cursor with `agent status`, Grok with `grok models`, Antigravity by creating an ACP session. When a tool is not signed in, a sign-in window opens on the computer. The run waits up to 5 minutes and checks every 5 seconds.
6. Each tool that has an ACP server is checked by creating a session over that server. That is the self-check that Iris can use the tool.
7. A `PATH` change made after the host started is found, because the check reads the person's Windows PATH on every run.
8. A tool named `agent` that runs Grok's program is reported as a warning, and that program is not run.
9. Only one run can go at a time. The checklist refreshes when a run ends.

## Container map

- `packages/host/src/cli-setup-catalog.ts`: the four tools, their install commands, sign-in checks, and ACP servers.
- `packages/host/src/cli-setup.ts`: the status check (pure).
- `packages/host/src/cli-setup-probe.ts`: the real probe (`where.exe`, `reg query`, `--version`). It runs `.cmd` shims through `cmd.exe`.
- `packages/host/src/cli-install.ts`: the plan and the step runner (pure, takes its effects as functions).
- `packages/host/src/cli-install-runtime.ts`: the real effects: install commands, sign-in windows, `status` and `models` checks, and the ACP handshake.
- `packages/host/src/cli-install-handler.ts`: one run at a time, progress to every paired phone.
- `packages/host/src/control.ts`: `cli_status`, `cli_install` and `cli_signin` messages. Unpaired phones are refused, and installs need `confirmed: true`.
- `apps/phone/www/cli-install-model.js`: the rules for the confirmation, the progress labels, and the result line.
- `apps/phone/www/cli-setup-model.js`: the checklist markup and the sign-in button.
- `apps/phone/www/onboarding.js`: the sheet, the confirmation, progress, and the handlers.
- `apps/phone/www/boot.js`: routes the messages.

## Smoke scenario

1. _Given_ the host runs on Windows and the phone is paired
2. _When_ the person opens the setup sheet, taps "Install all", confirms, and finishes each sign-in window
3. _Then_ every step shows ok, and the checklist shows each tool as installed and signed in

## Fallback validation

- Repo gate (from the repo root): `bash scripts/validate-bootstrap.sh --agent`
- Unit suites: `pnpm test`
- Clean-machine check: the manual checks below. They install software and open sign-in windows, so CI does not run them.

## Tests

- Automated: yes for the rules and the checklist. The real installs and sign-in windows are checked by hand (Manual checks below).
- `packages/host/src/cli-setup.test.ts` (11): detection, Grok collision, version checks, PATH order, registry parsing, cache.
- `packages/host/src/cli-install.test.ts` (7): the plan, install success, sign-in already done, failed install skipping later steps, sign-in timeout, ACP failure.
- `apps/phone/src/cli-setup-model.test.ts` (10) and `apps/phone/src/cli-install-model.test.ts` (7): readiness, progress, markup, escaping, confirmation lines, result line.
- Checked on the development PC, not in the test suite: a real "Install all" run with the real runtime (all steps ok), the sign-in checks for Cursor, Antigravity and Grok, and the ACP self-checks for Cursor and Antigravity.
- Not yet checked: the sign-in window itself (it opens a console on the computer), a real install from a clean machine, and the sheet on a phone.

## Manual checks

1. On a clean Windows PC with nothing installed, "Install all" installs each tool, opens the sign-in windows in turn, and ends with all steps ok.
2. Cancel the confirmation. Nothing runs.
3. Close a sign-in window without signing in. The run reports that sign-in did not finish in time, and "Sign in on this computer" starts it again.
4. Stop the host during a run. The phone shows no result, and the next run is accepted once the host is back.
5. The Android app needs a rebuild to include the new web files.

## Decisions

- C-10: "Install all" runs only the catalog's fixed install commands, after the person confirms them. Supersedes C-8.
- C-11: Iris talks to both Cursor and Antigravity over ACP.
- C-12: the Windows PATH order was changed so `agent` runs Cursor's CLI, with a backup.

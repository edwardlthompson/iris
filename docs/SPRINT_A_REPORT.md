# Sprint A (Code bot) status, 2026-12-15

## Summary

- No Sprint A row passed its full gate in this session. 68 A-rows are still open in `GAP_LIST.md`.
- The Claude CLI leg now gets `device_action`. A live Code-chat run reached the host, and the host's node dispatch answered it. No node was connected, so the answer was a failure.
- The desktop app is connected to the host but not paired, so no desktop node answers. Pairing needs owner approval.
- Phone `<phone-serial>` is not attached, so every Sprint A gate that needs the phone is stopped.

## Why no row passed

Row A-006 is first in file order. Its gate has five steps:

| Step | Status |
|---|---|
| 1. Tests red, then green | Done earlier: 2 failing, then 14 passing |
| 2. `npx tsc --noEmit -p packages/host/tsconfig.json` clean | Was clean when run earlier. Fails now in the other program's code (see Typecheck) |
| 3. Suites from a clean `git archive HEAD` checkout | Not run |
| 4. Android build, install on phone `<phone-serial>`, screenshot | Not run: phone not attached |
| 5. Desktop stage | Not run: owner decision, and the desktop is not paired |

The board rule is never to move past a row that has not passed, so no later row was started.

## Device route (`device_action` on the Claude CLI leg)

- What changed: a Claude CLI run gets an MCP server named `iris_device` with one tool, `device_action`. Read-only and sandbox runs get none. Files are listed under "Uncommitted changes".
- Tests, re-run at 10:47: host `device-bridge` tests 14 of 14 pass; adapter tests 20 of 20 pass.
- Live run, 10:37 (tablet Code chat, stream file `0mxot2hhj-9yxyup.jsonl`): the model called `mcp__iris_device__device_action` at 10:37:29. The result came back at 10:37:36 as `No connected node responded in time.`
- Not verified: an Android answer. The tablet's screen changed during the run (see "Phone and tablet").

## Desktop remote

- The desktop WebView is connected to the host, but its profile has no device token, so it is unpaired. Its pairing gate needs the 6-digit code. I did not enter the code or trigger pairing.
- The release binary (built 12/14 03:19) predates the remote commands: `is_remotely_operable` and `consume_pending_unpair` are not in it. The source changed later (12/14 10:44 and after).
- A new build from current source finished at 10:49 into `C:\Users\edwar\AppData\Local\Temp\iris-desktop-build\release\iris-desktop.exe`. It is not launched. Build log: `C:\Users\edwar\AppData\Local\Temp\claude\s\276782841899\scratchpad\desktop-build.log`.
- Build result: exit 0, no warnings, finished in 3m 24s (`cargo build --release --offline --locked`, so `Cargo.lock` is unchanged). The binary is 11,741,184 bytes and contains the Rust remote commands `is_remotely_operable`, `consume_pending_unpair` and `iris-link-started`, which the 03:19 binary lacked. Its web UI is compressed inside the binary, so the node reply code could not be confirmed by grep. The build used the current `apps/phone/www` tree.
- Launching the new build runs the app's own startup pairing, which reads the local pair code. That is a pairing action, so it waits for owner approval.

## Phone and tablet

- Phone `<phone-serial>`: not in `adb devices`. Needs USB reattached.
- Tablet `<tablet-serial>`: attached. A Community Bot Gallery sheet was open at 10:43 that I did not open. I tapped its Close bar twice. I did not tap any Add button. The screen then went black, and Iris came back on the Bots tab as a new process (24186) with a changed bottom bar. Something else appears to be driving the tablet.

## Typecheck

`npx tsc --noEmit -p packages/host/tsconfig.json` at 10:47 exits 2 with 8 errors. None are in the device-bridge code.

- `packages/host/src/bot-kb.ts:40`: possibly-undefined index under `noUncheckedIndexedAccess`.
- `packages/host/src/control.ts` lines 2594 to 2830: bot-file code uses `mkdirSync`, `writeFileSync` and `loadBots` without imports or definitions, and `InMsg` has no `id`.

These come from the other program's uncommitted edits. I did not change them.

## Other open items

- `packages/host/src/pool-runtime.ts` (about line 1341): the pool `device_action` path passes raw arguments to `requestNodeAction` without `parseDeviceRequest`. The Claude route validates them. The two paths should match.
- Phone findings still open: the notebook cell editor capitalises code (`x = 2` became `X = 2`). `openSheet()` in `shell.js` returns nothing, but six sheets read its return value.

## Uncommitted changes from this work (nothing committed or pushed)

- New: `packages/host/src/device-bridge-core.ts`, `device-bridge.ts`, `device-bridge-mcp.ts`, `device-bridge-mcp-serve.ts`, `device-bridge.test.ts`, `device-bridge-mcp.test.ts`; `packages/adapter-claude/src/cli-args-mcp.test.ts`.
- Changed: `packages/adapter-claude/src/cli-runtime.ts`, `runtime.ts`, `session.ts`; `packages/host/src/control.ts` (import at line 46, wiring near line 3765); `packages/host/package.json` (build script); `packages/host/src/node-actions.ts` (line 24 type fix, in another program's file); `GAP_LIST.md` (route note on row A-094).
- Earlier, row A-006: `packages/host/src/pool-ast-rewrite.ts`, `pool-ast-rewrite.test.ts`.

## Needed from the owner

1. Reattach phone `<phone-serial>` over USB, and confirm it shows as `device` in `adb devices`.
2. Approve desktop pairing (see the closing question in the chat reply).
3. Decide whether tablet `<tablet-serial>` can stand in for the phone on non-layout gate steps. The board already names the tablet for the Repo tools device checks of rows A-008, A-010, A-013 and A-016. The gate in this work names the phone.
4. Decide the A-006 desktop stage: accept it as not run, as with A-005, or run it once the desktop is paired.
5. Approve commits. None were made. Pushes need approval under CLAUDE.md.
6. Downloads need permission: A-017 (`ipykernel`, `jupyter_client` from PyPI) and A-053 (`glab`). Not requested.
7. Owner-decision rows stay as they are on the board: A-020, A-094, A-107, A-120.

# Pipeline, Stop, usage and approvals (2026-12-06)

## Acceptance

- ✅ Claude plan meters prefer `claude -p "/usage"` (same bars as the CLI); OAuth fills absolute resets
- ✅ Venice chip shows remaining USD (recharge floor $10); no fake 100% at $10–$20
- ✅ Phone `pushPrefs` includes `approval` so Turbo reaches the host
- ✅ Stop keeps the queue, kills ACP trees immediately, denies pending approvals, broadcasts `run_stopped`
- ✅ Android approval notices vibrate and offer Allow/Deny quick actions over the sealed link socket
- ✅ Antigravity capability table matches CLI reality; gap list in `docs/specs/antigravity-parity-gaps.md`

## Why the last prompt felt fragile

Review of the coding path (phone → sealed WS → `control.ts` → CLI/Claude/pool):

1. **Stop vs busy** — Stop cleared local `holdRun` but chat polls re-applied host `busy` until cancel’s 5s grace finished, so the run card bounced back. Cancelled turns still toasted “Reply ready”.
2. **Queue wipe** — Stop set `queued = []` on the phone only; host never held that queue.
3. **Turbo prompts** — `pushPrefs` omitted `approval`, so host `ui-prefs.json` stayed Ask while the phone UI showed Turbo.
4. **Claude usage** — OAuth-only readings can diverge from the CLI `/usage` bars; CLI poll is now primary.
5. **Venice dial** — `usd * 10` treated $10 as 100%, so any larger top-up looked full.
6. **ACP cancel** — `session/cancel` then 5s grace before kill; user Stop now kills the tree immediately.

Automated coverage: `cli-usage.test.ts`, `venice-meter.test.ts`, `approvals.test.ts` (denyAll), existing ACP cancel tests. Live Claude CLI poll needs Claude installed on the host PC.

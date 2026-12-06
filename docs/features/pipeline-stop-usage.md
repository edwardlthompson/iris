# Feature: pipeline-stop-usage

Stop, usage meters, Turbo prefs, and Android approval notices for the coding path (2026-12-06).

## Acceptance criteria

- ✅ Claude plan meters prefer `claude -p "/usage"` (same bars as the CLI); OAuth fills absolute resets
- ✅ Venice chip shows remaining USD (recharge floor $10); no fake 100% at $10–$20
- ✅ Phone `pushPrefs` includes `approval` so Turbo reaches the host
- ✅ Stop keeps the queue, kills ACP trees immediately, denies pending approvals, broadcasts `run_stopped`
- ✅ After Stop, the phone keeps a latch until the host is idle so the run card does not bounce and the queue does not flush early
- ✅ Android approval notices vibrate and offer Allow/Deny quick actions over the sealed link socket
- ✅ Antigravity capability table matches CLI reality; gap list in `docs/specs/antigravity-parity-gaps.md`

## Smoke scenario

1. _Given_ the host is running with Claude and Venice configured, and the phone is paired
2. _When_ the owner opens the usage sheet, Stop a running CLI turn with a queued follow-up, and receives an Allow/Deny prompt on Android
3. _Then_ Claude/Venice figures match the CLI and remaining dollars, the queue survives Stop, and the approval notice can Allow or Deny without opening the app

## Container map

| Layer | Path |
|-------|------|
| Claude CLI usage parse | `packages/adapter-claude/src/cli-usage.ts` |
| Claude OAuth + CLI merge | `packages/adapter-claude/src/oauth-usage.ts` |
| Venice remaining $ | `packages/host/src/venice-featured.ts`, `packages/host/src/legs.ts` |
| Stop / approvals | `packages/host/src/control.ts`, `packages/host/src/approvals.ts`, `packages/adapter-acp/src/turn.ts` |
| Phone Stop latch + prefs | `apps/phone/www/boot.js` |
| Usage chip / sheet | `apps/phone/www/tools-ui.js`, `apps/phone/www/list-sort.js` |
| Android notify + seal | `apps/phone/android/.../IrisLinkService.java`, `ControlCrypto.java` |
| Antigravity caps | `packages/adapter-antigravity/src/capabilities.ts` |
| Gap list | `docs/specs/antigravity-parity-gaps.md` |

## Tests

- Automated: yes — `packages/adapter-claude/src/cli-usage.test.ts`, `packages/host/src/venice-meter.test.ts`, `packages/host/src/approvals.test.ts`, `packages/adapter-acp` cancel tests, `apps/phone/src/run-card.test.ts`
- Coverage: CLI prose parse, Venice meter formula, deny-all on Stop, ACP cancel reason, run-card stage latch

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `pnpm exec vitest run packages/adapter-claude/src/cli-usage.test.ts packages/host/src/venice-meter.test.ts packages/host/src/approvals.test.ts apps/phone/src/run-card.test.ts`

## Why the last prompt felt fragile

Review of the coding path (phone → sealed WS → `control.ts` → CLI/Claude/pool):

1. **Stop vs busy** — Stop cleared local `holdRun` but chat polls re-applied host `busy` until cancel’s grace finished, so the run card bounced back. Cancelled turns still toasted “Reply ready”.
2. **Queue wipe** — Stop set `queued = []` on the phone only; host never held that queue.
3. **Turbo prompts** — `pushPrefs` omitted `approval`, so host `ui-prefs.json` stayed Ask while the phone UI showed Turbo.
4. **Claude usage** — OAuth-only readings can diverge from the CLI `/usage` bars; CLI poll is now primary.
5. **Venice dial** — `usd * 10` treated $10 as 100%, so any larger top-up looked full.
6. **ACP cancel** — `session/cancel` then 5s grace before kill; user Stop now kills the tree immediately.

Live Claude CLI poll still needs Claude installed on the host PC.

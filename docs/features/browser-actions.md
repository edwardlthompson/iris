# Feature: Browser actions (Phase 4b) and sign-in handoff (Phase 4c)

> Spec: [docs/specs/bot-parity-plan.md](../specs/bot-parity-plan.md), Phase 4b and 4c. Board row: "P2 Browser actions and sign-in handoff". Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Status

Phase 4b is built and tested in `packages/host/src/browser/`: a page action is classed as a read or an act, and each one goes through the approval ladder. A read asks only at Ultra, and an act asks at Auto, Ask and Ultra. A typed value into a password field is refused before any approval. Phase 4c, the sign-in handoff and the secure fill with a per-bot secret store, is not built. The spec says it needs a security review before it ships, so the board row is blocked (❌) until that review (S86-33).

## Acceptance criteria

- ✅ Each action is classed as a read or an act. A read runs at Turbo, Auto and Ask, and waits for the owner at Ultra, which asks before every tool use (`actions.test.ts`)
- ✅ At Auto, Ask and Ultra, a click or a typed value waits until the owner approves it, and does not run before then. At Turbo it runs without asking (`actions.test.ts`)
- ✅ The page must still be on the bot's allowlist before any action; a page that has moved off the list is refused (`actions.test.ts`)
- ✅ The question to the owner names the action and leaves out any typed text (`actions.test.ts`). The phone prompt that shows it is not wired (see Not checked)
- ✅ Typing into a password field is refused, and nothing is typed (`actions.test.ts`)
- 🔲 The live click and type through Chrome or Edge. Not run: no Chrome or Edge is installed on the build computer (S86-31)
- ❌ Sign-in handoff: the run pauses, a visible window opens, and the run resumes on OK. Not built; needs the security review (S86-33)
- ❌ Per-bot secret store, and `secure_fill`, which types a value and returns no value. Not built; needs the security review (S86-33)

## Smoke scenario

1. _Given_ a bot page on the allowlist and approval level Ask
2. _When_ the bot clicks or types on that page
3. _Then_ the action waits for the owner, a password field is refused before anything is typed, and `packages/host/src/browser/actions.test.ts` passes

## Container map

| Layer | Path |
|-------|------|
| Action classes, approval gate, password refusal | `packages/host/src/browser/actions.ts` |
| Playwright page session (open, click, type, read) | `packages/host/src/browser/page-session.ts` |
| Tests: 16 tests, covering the approval matrix at each level, the password refusal, the allowlist check and the text cap | `packages/host/src/browser/actions.test.ts` |

The browser folder passes 32 tests in total, with the live test skipped by default (`IRIS_LIVE_BROWSER=1` runs it).

## Tests

- Automated: yes. `packages/host/src/browser/actions.test.ts` covers the approval matrix, the password refusal, the allowlist check, and the text cap. The live browser test stays skipped unless `IRIS_LIVE_BROWSER=1`.
- Coverage: the acceptance criteria above name `actions.test.ts`. A click on a real page stays 🔲.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist). A live Chrome or Edge check is not run here.
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run packages/host/src/browser/actions.test.ts`

## Not checked

- Click and type on a real page, in a live browser.
- The phone prompt for a click, a typed value or a read, and the bot's tool list. Neither is in this row's scope, as with the read (S86-31).
- The sign-in handoff and the secure fill. These need the security review first.

## Decisions

Recorded in `docs/DECISIONS.md` as S86-32 and S86-33. The read is in `docs/features/browser-read.md` (S86-28 to S86-31).

# Feature: Browser read (Phase 4a)

> Spec: [docs/specs/bot-parity-plan.md](../specs/bot-parity-plan.md), Phase 4a. Board row: "P2 Browser read". Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Status

The module is built and tested. A page is checked against a domain allowlist, the owner is asked first at the levels that ask for fetches, and the page is read as text with Playwright. Not connected yet: the bot's tool list, the phone prompt at Ask, and an allowlist stored with each bot. Not checked: a live browser run, because no Chrome or Edge is installed on the computer where this was built.

## Acceptance criteria

- ✅ A page outside the allowlist is refused before anything opens, and the owner is not asked (`read.test.ts`, `allowlist.test.ts`)
- ✅ Opening a page asks the owner at Auto, Ask and Ultra, as web fetch does; Turbo does not ask (`read.test.ts`, `approval-ladder` rules)
- ✅ A page must be public http or https, with no credentials, and its requests to hosts off the allowlist are aborted, including redirects (`allowlist.test.ts`; the abort is in `playwright-driver.ts` and is not run live)
- ✅ The text is capped at 20,000 characters, and the result says it was cut (`read.test.ts`)
- ✅ A missing browser gives a clear reason rather than a crash (`playwright-driver.test.ts`, `read.test.ts`)
- 🔲 Each bot has its own allowlist, stored with the bot. Not built: the module takes the list as an input (S86-31)
- 🔲 The bot can call the read as a tool. Not wired into the bot's tool list (S86-31)
- 🔲 A live read through Chrome or Edge. Not run (S86-31)

## Smoke scenario

1. _Given_ an allowlist that includes the page's host
2. _When_ a read is requested
3. _Then_ a page off the list is refused before a browser opens, and an allowed page returns text capped at 20,000 characters

## Container map

| Layer | Path |
|-------|------|
| Allowlist and URL rules | `packages/host/src/browser/allowlist.ts` |
| Read with the Ask gate | `packages/host/src/browser/read.ts` |
| Playwright driver and browser lookup | `packages/host/src/browser/playwright-driver.ts` |
| Public-address rules (shared) | `packages/host/src/triggers/watch-page.ts` (`checkWatchUrl`) |
| Tests | `packages/host/src/browser/*.test.ts` |

## Limits

| Limit | Value | Where |
|-------|-------|-------|
| Text per read | 20,000 characters | `PAGE_TEXT_LIMIT` |
| Time per page | 20 seconds | `PAGE_TIMEOUT_MS` |
| Browser | Chrome or Edge already installed. `IRIS_BROWSER_PATH` overrides the search | `findBrowserPath` |
| Playwright | `playwright-core` 1.65.2, pinned | `packages/host/package.json` |

Each read starts a browser and closes it afterwards. Nothing is downloaded at install time.

## Tests

- Automated: yes. `packages/host/src/browser/*.test.ts` covers the allowlist, the read gate, and the missing-browser path. The live test stays skipped unless `IRIS_LIVE_BROWSER=1`.
- Coverage: the acceptance criteria above name the test files. A live browser read stays 🔲.

```
pnpm exec vitest run packages/host/src/browser
IRIS_LIVE_BROWSER=1 pnpm exec vitest run packages/host/src/browser/playwright-live.test.ts
```

Expected: the first command runs 3 files and 16 tests, and the live test is skipped. The live test needs Chrome or Edge. It opens `https://example.com/` only, and it downloads nothing.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist). A live Chrome or Edge check is not run here.
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run packages/host/src/browser`

## Not checked

- The live read. No Chrome or Edge was found on the build computer, so the driver has not launched a browser yet.
- The bot's tool list, and the phone prompt at Ask.
- A per-bot allowlist stored with the bot.
- Subresources. A page that loads scripts or images from other hosts gets those requests aborted. This is the intended rule, but it has not been seen on a real page.

## Decisions

Recorded in `docs/DECISIONS.md` as S86-28 to S86-31.

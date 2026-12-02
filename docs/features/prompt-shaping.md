# Prompt shaping

Sprint 27, row 27. Before a task goes to the model, Iris adds the sections its family of models is known to need: what done looks like, the repo's own pass-or-fail checks, the evidence to report, and the constraints. The user's words are sent as typed.

## Acceptance criteria

- ✅ A question, or a fixed-reply instruction such as "reply with exactly one word", is sent exactly as typed. Test: `packages/host/src/prompt-shape/shape.test.ts`, `packages/host/src/prompt-shape/shape-fixtures.test.ts`
- ✅ A change request gets only the sections its family's rules have and the text lacks: Done when, Checks, Evidence, Constraints. Test: `shape.test.ts`, fixtures
- ✅ The user's words are always in the sent text, untouched, and a Done when section the user wrote is kept. Test: `shape.test.ts`, fixtures
- ✅ Shaping twice gives the same text. Test: `shape.test.ts` ("is idempotent")
- ✅ Checks name the repo's own pass-or-fail scripts (typecheck, lint, test), run by the package manager its lockfile names. Test: `checks.test.ts`, `repo-checks.test.ts`
- ✅ Each family has its own rules: Claude (a command that passes or fails, and the output asked for), GPT (keep going, review the diff, end with a short summary), Gemini (rules first, a unit test for new code), Grok and any unknown model (the generic rules). Test: `family.test.ts`, `shape-fixtures.test.ts`
- ✅ Routing does not change: shaping runs after the model is picked and never changes which model gets the prompt. Test: `packages/host/src/route-prompt-shape.test.ts`
- ✅ Nothing shaping adds uses capital-letter emphasis. Test: `shape.test.ts` ("never adds capital-letter emphasis")
- ✅ The live feed shows a collapsed "Sent as" line when shaping changed the text: it names the sections added, and opens to the text the model received, escaped. Tests: `packages/host/src/sent-as.test.ts`, `apps/phone/src/sent-as.test.ts`, `apps/phone/src/live-filter.test.ts` (a `sent` step is a prompt item)
- 🔲 A live prompt from the phone, checked on the host (needs the owner's OK: a host restart and a live run)

## Smoke scenario

1. _Given_ the host runs with a repo whose package.json defines `lint` and `test`
2. _When_ a phone sends "Fix the typo in the README title."
3. _Then_ the host sends the same sentence followed by Done when, Checks (`pnpm lint`, `pnpm test`), Evidence and Constraints, and the model it picked is the same as without shaping

## Container map

| Layer | Path |
|-------|------|
| Family and task detection | `packages/host/src/prompt-shape/family.ts`, `task.ts` |
| Sections the text already has | `packages/host/src/prompt-shape/coverage.ts` |
| Rules by family | `packages/host/src/prompt-shape/rules.ts` (registry), `rules-generic.ts`, `rules-claude.ts`, `rules-gpt.ts`, `rules-gemini.ts` |
| Shaping | `packages/host/src/prompt-shape/shape.ts` |
| Check commands | `packages/host/src/prompt-shape/checks.ts` (pure), `repo-checks.ts` (reads the repo folder) |
| Routing | `packages/host/src/route-prompt.ts` (`sentText`, `shape`), `packages/host/src/control.ts` (sends `sentText`, including on a token handoff) |
| Fixtures | `packages/router/test/fixtures/prompt-shape.json` |
| Sent as (host) | `packages/host/src/sent-as.ts` (the step), `packages/host/src/control.ts` (emits it after the routing note) |
| Sent as (phone) | `apps/phone/www/agent-stream.js` (the `sent` item, a collapsed `details`), `apps/phone/www/live-filter.js` (a prompt item), `apps/phone/www/css/remote-b.css` |

## Tests

- Automated: yes — `pnpm exec vitest run packages/host/src/prompt-shape packages/host/src/route-prompt-shape.test.ts`
- Coverage: task detection, sections, each family's rules, check commands, routing, and the fixture file (eight cases).

## Fallback validation

- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Unit tests, from the repo root: `pnpm exec vitest run packages/host/src/prompt-shape packages/host/src/route-prompt-shape.test.ts`

## Decisions

- **The user's text is never edited.** The plan had shaping remove capital-letter emphasis from what the user wrote. That would change the user's words, which the plan also forbids, so shaping only adds sections, and it never adds emphasis.
- **Gemini's rules go before the task**, because Google's guidance puts the critical rules first and the task last. Every other family's rules go after the task.
- **Shaping runs after the model is picked**, and a token handoff to the next agent reuses the same sent text rather than shaping it again for that agent.
- **GPT's keep-going line is left out** when the user's text asks to be consulted ("ask me", "confirm"), because conflicting instructions cost GPT-5 reasoning.
- **Grok gets the generic rules.** Its official Grok Build overview has no prompting guidance.
- **The Sent as line is a feed step.** Shaping emits a `sent` step only when it changed the text. The step is recorded in the stream history like the routing note, so it comes back on reconnect. It names the sections added, and the text sits in a collapsed `details`, so the feed stays short.
- **Sources read:** Anthropic's Claude Code best practices (through a page summary); OpenAI's GPT-5 prompting guide (dated 7 Aug 2025); Google's prompting strategies page (AI Studio) and the Android Studio agent best practices. OpenAI's coding cheatsheet PDF could not be read as text, so it is not used. Community guides were not used.
- **Still unread:** Google's AI Studio coding-agent guide, and the OpenAI cheatsheet. Revisit them if the rules change.

## Notes

- Row 28 adds the phone's Sent as line: `agent-stream.js`, `live-filter.js` and `remote-b.css`. The service-worker cache is now `iris-shell-v104`, and the stylesheet link is `?v=85`.
- The sent text is built from the host's own check commands, so a repo without a package.json gets the generic "run the project's own test command" line.

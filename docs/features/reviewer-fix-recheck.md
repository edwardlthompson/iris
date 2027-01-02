# Feature: Reviewer fix-and-recheck (GAP-04)

> Gap list row GAP-04 (top 4). A reviewer finding becomes one fix turn with approval asked per tool call, then a read-only re-review. A PR review comment can take the same path (STR-09). A diff that was already reviewed is skipped unless forced (STR-01).

## Acceptance criteria

- ✅ A finding becomes one fix turn; the fix turn asks approval for each tool call (`bugbot-fix.test.ts`)
- ✅ After the fix, a read-only re-review runs; an empty diff is reported as no change (`bugbot-fix.test.ts`)
- ✅ A PR review comment becomes one fix turn through the same path (`gap-controls.test.ts`)
- ✅ A diff already reviewed is skipped unless `force: true` is sent (`str-wins.test.ts`)
- 🔲 No phone or desktop screen for the reviewer yet; the phone has no bugbot screen

## Smoke scenario

1. _Given_ the reviewer reports a finding with a file, a line and a summary
2. _When_ the owner sends `bugbot_fix` with that finding
3. _Then_ the phone gets `tool_approval` requests during the fix turn, then `bugbot_fix_result` with the re-review text

## Container map

| Layer | Path |
|-------|------|
| Finding checks, fix prompt, fingerprint | `packages/host/src/bugbot-review.ts` |
| Messages: `bugbot_fix`, `bugbot_review`, `pr_comment_fix` | `packages/host/src/control-code-extras.ts` |
| Approval prompts | `packages/host/src/approvals.ts` |

## Tests

- Automated: yes — `packages/host/src/bugbot-fix.test.ts`, `packages/host/src/gap-controls.test.ts`, `packages/host/src/str-wins.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| A fix could land without the owner seeing its tool calls | Each fix turn runs at approval "ask" and each tool call asks on the phone |
| Model text could become a finding with no line | `findingFromRequest` needs a file, a summary and a line of at least 1 |
| A failed review could be remembered as done | The fingerprint is stored only after a review succeeds |

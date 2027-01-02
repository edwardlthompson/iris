# Feature: Dependency security scan with PR comment (GAP-06)

> Gap list row GAP-06 (top 6). Reads `pnpm audit --json`, keeps the worst items, and formats one PR comment. Posting needs the owner's explicit confirm.

## Acceptance criteria

- ✅ Both `pnpm audit --json` shapes are read, the older advisories list and the newer vulnerabilities map (`security-scan.test.ts`)
- ✅ The comment lists the worst items first, capped at 25, under 6000 characters, and says nothing was changed (`security-scan.test.ts`)
- ✅ Titles and names are cleaned before they reach a comment, and only https links are kept (`security-scan.test.ts`)
- ✅ Posting needs `confirm: true` and a valid PR number, and runs `gh` with the body as one argument (`gap-controls.test.ts`, `security-scan.test.ts`)
- 🔲 The scheduled scan on a routine is not built; the scan runs on demand
- 🔲 No phone screen for the scan yet

## Smoke scenario

1. _Given_ the host is running on a repo with a `pnpm-lock.yaml`
2. _When_ the owner sends `security_scan`
3. _Then_ the phone gets the counts and the comment text, and nothing is posted
4. _When_ the owner sends `security_scan_post` with a PR number and `confirm: true`
5. _Then_ `gh` posts one comment on that PR, and the result carries its URL

## Container map

| Layer | Path |
|-------|------|
| Parse, summarise, format, run `pnpm audit`, post with `gh` | `packages/host/src/security-scan.ts` |
| Messages: `security_scan`, `security_scan_post` | `packages/host/src/control-code-extras.ts` |

## Tests

- Automated: yes — `packages/host/src/security-scan.test.ts`, `packages/host/src/gap-controls.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| A comment could be posted by accident | Posting needs `confirm: true` in the message, and is refused without it |
| `pnpm audit` exits non-zero when it finds issues | The runner reads stdout on failure, so findings are not lost |
| Markdown in an advisory title could break the comment | Backticks, pipes and line breaks are replaced before formatting |

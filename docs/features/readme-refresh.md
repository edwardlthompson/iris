# README refresh

Sprint 29, row 36 in `BUILD_PLAN.md`. The README now says what the repo does today, and a claims table names the file that checks each claim. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

This is a docs-only change. The automated check is `scripts/check-readme.test.mjs`. No code, phone or device behaviour changed, so there is no device check.

## Acceptance criteria

- ✅ The README does not mention Tailscale, which is no longer a route. Test: `scripts/check-readme.test.mjs` ("the README does not mention Tailscale, which is no longer a route")
- ✅ The Compare link goes to Appendix E of the product work order, and that heading exists in `docs/PRODUCT_WORK_ORDER.md`. Test: "the Compare link goes to Appendix E of the product work order, and that heading exists"
- ✅ Every local link in the README points at a file in the repo. Test: "every local link in the README points at a file in the repo"
- ✅ The README has a claims table with Claim, Status and Checked by columns. Test: "the README sets out each claim with its status and where it is checked"
- ✅ Every file the claims table names exists, both linked docs and code paths. Test: "every file the claims table names exists"
- ✅ Each status matches the feature doc it cites. Checked by reading each cited doc when the README was written. Not automated.
- ✅ The check runs in `pnpm test`: the `test` script in `package.json` lists `scripts/check-readme.test.mjs`.

## Smoke scenario

1. _Given_ the README is rewritten and the check is in the `test` script
2. _When_ `node --test scripts/check-readme.test.mjs` runs
3. _Then_ all five tests pass, and every file the claims table names exists

## Container map

| Layer | Path |
|-------|------|
| The README and its claims table | `README.md` |
| The checks | `scripts/check-readme.test.mjs` |
| The test run | `package.json`, `test` script |
| This doc | `docs/features/readme-refresh.md` |

## Tests

- Automated: yes — `scripts/check-readme.test.mjs` (five tests, Node's test runner), run by `pnpm test`.
- Red first: before the rewrite, three of the four original tests failed (Tailscale, the Compare link and the claims table). The local-link test passed, because the old README's links all resolved. The fifth test, which checks the files the claims table names, was added after the rewrite and passed on the first run.
- Coverage: the Tailscale mention, the Compare link and its heading, the local links, the claims table header, and the existence of every file the table names. The status words are not tested; they are checked by reading the cited docs.

## Fallback validation

Not needed: automated tests exist.

- Command: `node --test scripts/check-readme.test.mjs`
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **The competitor matrix is gone.** Some of its "Yes" cells are not true today: the two-stage classifier is not wired, and the host does not call the ledger. The Compare link now points to Appendix E, where the comparison belongs.
- **Status means what the code does, not what was planned.** Built needs the code in the repo and its tests passing. Open marks a device or live check still to run. Not wired marks code that nothing calls.
- **Tailscale is gone from the README.** The remote path is the opt-in Cloudflare quick tunnel, as `docs/features/remote-access.md` records.
- **The claims-table header test allows column padding.** Prettier pads Markdown table cells, so the header test accepts any spacing. The header text itself is still exact.
- **The CLI legs are described as built.** Their live check with no editor window passed. A prompt from the phone has not been run, and the README says so.

## Open items

- A prompt sent from the phone to a command-line leg has not been run. The README says so until `docs/features/cli-legs.md` records it.
- `package.json` still describes the project as "with cost-aware routing". The README does not claim cost-based routing. Change the description when someone decides its wording.
- When a device or live check passes, update the feature doc first, then the README row.

# Feature: Remote worker machine (GAP-10)

> Gap list row GAP-10 (top 10). This doc records the decision. The build is not started, per the board rule that a design decision comes before any build row.

## Acceptance criteria

- ✅ The decision is recorded in `docs/DECISIONS.md` as RW-1: no remote worker is built now
- ✅ The board row GAP-10 points here and to RW-1
- 🔲 No remote worker exists. A build needs a new row with its own queue, state and pairing design

## Smoke scenario

1. _Given_ the owner reads `docs/DECISIONS.md`
2. _When_ they look up RW-1
3. _Then_ the reason is there, and it names what a future build must split first

## Container map

| Layer | Path |
|-------|------|
| Decision | `docs/DECISIONS.md` (RW-1) |
| Board row | `BUILD_PLAN.md` (GAP-10) |

## Tests

- Automated: no — this is a design decision with no code change, so nothing can be executed. The check is that the board row and RW-1 agree.

## Fallback validation

- Why tests are not feasible: the change is a written decision; there is no behaviour to run. The check is a read of RW-1 against this doc and the board row.
- Command: `bash scripts/check-feature-specs.sh`

## Critique

| Issue | Resolution |
|-------|------------|
| A remote worker could be built without a decision | The row is closed only with RW-1; a build needs a new row |
| A second machine could reuse one queue and be confused | RW-1 names the split a future build needs first |

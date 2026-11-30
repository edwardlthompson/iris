---
description: "Save session checkpoint before /clear or /compact"
---
# Save session checkpoint

Write the portable checkpoint `.agent/session-state.md` (gitignored; copy the shape from `.agent/session-state.md.example`) from the current context, so the next session can pick up without a re-read:

- repo mode (Bootstrap vs Reference)
- the active stack, from `.cursor/stack-selection.json` if it exists
- the current BUILD_PLAN sprint and row, and the sequential step
- a brief note of the in-progress feature path
- the last verification command, its exit code, and what it showed
- `destructive_ops_approved`: add `git push` only when the user invoked `/push` or `/ship` this session

Then merge what the next session needs from the repo, by reading (not by a script):

1. The first ~20 lines of `CHANGELOG.md` `[Unreleased]`: say whether it has entries.
2. Open `[HUMAN]` and `[ADB]` rows in `BUILD_PLAN.md`.
3. The last CI result, with `gh run list --limit 1` when `gh` is available.

Keep the file short. Do not commit it.

Then tell the user to run `/clear` or `/compact`, and that `/restore` reads the file back.

Extra instructions from the user: $ARGUMENTS

Begin now.

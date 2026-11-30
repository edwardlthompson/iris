---
description: "Restore the session checkpoint"
disable-model-invocation: true
---
# Session state restore

Read `.agent/session-state.md` if it exists (shape: `.agent/session-state.md.example`).
Restore the repo mode, the stack, the sprint, and the sequential step it names.
Cross-check the stack against `.cursor/stack-selection.json` if that file exists.
Pick the working mode per @docs/CURSOR_MODES.md: Plan for non-trivial work, Agent for the next row.
Then delete the checkpoint file, so a stale one is not restored twice.

Extra instructions from the user: $ARGUMENTS

Begin now.

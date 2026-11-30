---
description: "Stack prune verification"
disable-model-invocation: true
---
# Stack prune verification

Init stack selection is in `.cursor/stack-selection.json`.
Read @.agent/AGENT_MEMORY.md active modules (checkboxes synced by init-project).
Confirm pruned `examples/` and `modules/` match the chosen stack; never delete LICENSE, CI, or scripts/.
Run `python3 scripts/agent-run.py validate-template-index` if modules changed.

Extra instructions from the user: $ARGUMENTS

Begin now.

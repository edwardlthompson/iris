---
description: "Balanced agent mode"
---
# Balanced agent mode

Default mode. LOCAL preferred; Cloud allowed when BUILD_PLAN venue says so.

```bash
python3 scripts/agent-run.py set-agent-mode -- --mode balanced --by balanced
python3 scripts/agent-run.py repo-status

```

Confirm mode=balanced. ADR-0010.

Extra instructions from the user: $ARGUMENTS

Begin now.

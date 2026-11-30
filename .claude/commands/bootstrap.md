---
description: "Sprint 0 super workflow"
disable-model-invocation: true
---
# Sprint 0 super workflow

Read and execute each sub-command in order. After each step, summarize pass/fail before continuing.

1. Read /init-project — execute fully
2. Read /prune — execute fully (skip if stack is `none` / all examples kept)
3. Read /setup — execute fully
4. Read /gates — execute fully
5. **Welcome Tour** (after gates): read /tour and execute that walk (or `docs/help/TOUR.md` if the walk cannot run as a command). Then mention `/coach` for later sessions. Point at `docs/CURSOR_DIRECTORY.md` if they want stack-scoped Cursor.Directory rules (human confirm).

Extra instructions from the user: $ARGUMENTS

Begin now.

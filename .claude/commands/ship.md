---
description: "Publish release super workflow"
disable-model-invocation: true
---
# Publish release super workflow

Invoking this command grants explicit approval for `git push` per destructive-ops rules. When running `/compact`, set `"destructive_ops_approved": ["git push"]` in session state for Claude Code hooks.

Read and execute each sub-command in order. After each step, summarize pass/fail.

1. Read /update-deps — execute fully (dry-run, audit, apply patch/minor). Do **not** `git push` in this step.
2. Read /prerelease — execute fully (deps already updated: audit-only + Release Please dry-run + autofix + `pre-release-gate.sh --local`)
3. Read /push — execute fully
4. Read /regress — execute fully (full GitHub pre-release-gate)

Extra instructions from the user: $ARGUMENTS

Begin now.

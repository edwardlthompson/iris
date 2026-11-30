---
description: "Weekly maintenance super workflow"
disable-model-invocation: true
---
# Weekly maintenance super workflow

Read and execute each sub-command in order. After each step, summarize pass/fail.

0. Run `python3 scripts/agent-run.py sync-open-prs-build-plan -- --apply` — mirror open Dependabot / Release Please PRs into BUILD_PLAN
1. Run `python3 scripts/agent-run.py cursor-feature-radar` — summarize top 3 new scored URLs from `CURSOR_RADAR_REPORT.md` (no auto-action)
2. Read /triage — execute fully
3. Read /update-deps — execute fully (local scan/audit/apply)
4. Read /dependabot — execute fully (leftover GitHub alerts/PRs)
5. Read /audit — execute fully

Extra instructions from the user: $ARGUMENTS

Begin now.

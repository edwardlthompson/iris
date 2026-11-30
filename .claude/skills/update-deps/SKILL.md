---
name: update-deps
description: Local-first dependency scan, dry-run, audit, and patch/minor apply. Use when /update-deps, /ship, or /prerelease.
disable-model-invocation: false
---

# Update dependencies (local-first)

See also: `.claude/commands/update-deps.md`, `scripts/update-deps.sh`

## Optional depsonar MCP check

When `.cursor/mcp.json` enables depsonar (copy from `.cursor/mcp.foss.example`):

1. Prefer `depsonar_scan` / `depsonar_check` / `depsonar_changelog` / `depsonar_audit` / `depsonar_live_cve`, then `depsonar_update` at patch/minor.
2. If a depsonar tool returns nothing within ~60 seconds, fall back to the CLI below.
3. Quick presence check (does not require a live MCP session): confirm `depsonar` appears in `.cursor/mcp.json` or the example file. Missing MCP is OK — CLI is the supported default.

```bash
# Optional: confirm example ships depsonar
grep -n depsonar .cursor/mcp.json .cursor/mcp.foss.example 2>/dev/null || true

```

## CLI fallback

```bash
python3 scripts/agent-run.py update-deps
python3 scripts/agent-run.py update-deps -- --apply
python3 scripts/agent-run.py update-deps -- --audit

```

Dry-run first. Do not git push. Halt on majors, Kotlin >=2.3.30, or HIGH+ audit findings.

Gradle from depsonar: `python3 scripts/agent-run.py apply-depsonar-gradle -- --pins 'id=ver'` then `--apply`. Never write Kotlin `>=2.3.30`.

## Command steps

> Skill: `.claude/skills/update-deps/`

Do **not** `git push`. Prefer `depsonar_*` MCP tools (`scan`, `check`, `changelog`, `audit` / `live_cve`, then `update` at patch/minor) when they are available. If a depsonar tool returns nothing in about 60 seconds, fall back to the CLI.

## Step 1 — Dry-run

```bash
python3 scripts/agent-run.py update-deps
```

Summarize outdated packages, majors, and Gradle fallback (`Gradle: Dependabot backup or enable depsonar MCP.`). Do not apply majors. Always render the dry-run canvas:

```bash
python3 scripts/agent-run.py render-upd-status
```

## Step 2 — Audit

```bash
python3 scripts/agent-run.py update-deps -- --audit
```

Halt on HIGH/CRITICAL. Optional: depsonar changelog for packages you will bump.

## Step 3 — Apply patch/minor only (after summarizing)

```bash
python3 scripts/agent-run.py update-deps -- --apply
```

Halt if Kotlin `>=2.3.30` or the Kotlin guard fails. Then `python3 scripts/agent-run.py verify`. If `examples/web`, `examples/node`, `examples/python`, or `examples/android` changed, run that stack’s tests (`npm test`, `uv run pytest`, `./gradlew test`).

Gradle plugins from depsonar must use the same cap (never write Kotlin `>=2.3.30` yourself):

```bash
python3 scripts/agent-run.py apply-depsonar-gradle -- --pins 'plugin.id=x.y.z,...'
python3 scripts/agent-run.py apply-depsonar-gradle -- --apply --pins 'plugin.id=x.y.z,...'
```

Stop for the human before commit/push unless they invoked `/ship` (which grants push after this step).

Begin now.

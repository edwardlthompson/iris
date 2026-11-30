---
description: "Feature or ADR plan, for Claude Code plan mode (Shift+Tab)"
---
# Feature or ADR plan (plan mode: Shift+Tab)

Read `docs/CURSOR_MODES.md` + active BUILD_PLAN row. Stay in plan mode until the plan has a resolved Critique; leave it only when the user approves.

- From `/build`: decide internally (Critique + Parallelization), then execute — no user pause.
- Standalone: trivial → Agent; else present single approach + resolved `### Critique` before coding.

Critique = Issue→Resolution table (null/empty, timeouts, races, exceptions; UI: empty/error/loading, focus, tokens, primary, i18n). No open risks. UI law: `docs/ux-ui-guidelines.md`.

Extra instructions from the user: $ARGUMENTS

Begin now.

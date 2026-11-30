---
name: codex-review
description: Advanced optional Codex CLI review into CODE_REVIEW.md. Use only when the human explicitly asks for /codex-review. Not first-time. Not part of /ship or /prerelease. Beginners use Cline.
disable-model-invocation: false
---

# Codex review (read-only, advanced)

Beginners skip this. First-time path is Cline (`docs/help/CLINE.md`).

See also: `.claude/commands/codex-review.md`, `docs/CODEX_REVIEW.md`

```bash
python3 scripts/agent-run.py run-codex-review
```

| Exit | Meaning |
|------|---------|
| 0 | `CODE_REVIEW.md` written |
| 3 | Skip — no `OPENAI_API_KEY` or `codex` CLI |
| 1 | Failure — do not append BUILD_PLAN from partial output |

After Critical/High findings: append 🔲 `[AGENT]` BUILD_PLAN rows, fix, then `watch-agent-gates --once --autofix`. Never ask Codex to apply patches.

## Command steps

> **Beginners skip this.** First-time path is Cline in Cursor (`docs/help/CLINE.md`). This command is **not** part of `/ship` or `/prerelease`.
> Skill: `.claude/skills/codex-review/`
> Docs: @docs/CODEX_REVIEW.md

Peer to `/audit` for model-diverse review. Codex is **read-only** — you apply repairs via BUILD_PLAN + `/fix`. Not required.

## Steps

1. Run:

```bash
python3 scripts/agent-run.py run-codex-review

```

- Exit `0`: wrote gitignored `CODE_REVIEW.md` (may have zero findings).
- Exit `3`: `SKIP: Codex review (no key/CLI)` — tell the human; do not invent findings.
- Exit `1`: parse/CLI failure — leave prior `CODE_REVIEW.md` untouched; halt this command.

2. If Critical/High findings exist in `CODE_REVIEW.md`, append a Sequential sprint to @BUILD_PLAN.md with one 🔲 `[AGENT]` row per Critical/High (link `F-00N`). Medium may be batched.

3. Implement AGENT rows top-to-bottom. After each:

```bash
python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope full --step none

```

4. Stop at 3-strike / exit `2`. Do not call Codex again to patch.

Begin now.

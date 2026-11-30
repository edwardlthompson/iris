---
name: best-of-n
description: Race N local worktrees/models on a hard fix. Use when /best-of-n or flaky gate comparison.
disable-model-invocation: false
---

# Best-of-N

See also: `.claude/commands/best-of-n.md`, `.cursor/worktrees.json`, `docs/LOCAL_MODELS.md`

Cap N by `check-local-compute` slots (max 3; 2 if RAM < 16G). One Ollama server only. Never `git push`.

Android races: isolate with per-worktree `ANDROID_SERIAL` (never share one emulator across runners).

## Command steps

> Skill: `.claude/skills/best-of-n/`

Compare models on a flaky or hard fix using **git worktrees (`claude --worktree`)** on This Computer. Do **not** `git push`. Do **not** start multiple Ollama servers (one local server is enough).

## 1. Budget N

```bash
python3 scripts/agent-run.py check-local-compute

```

Set **N** = `min(3, slots)` from that output. If `ram_gb` is under 16, use **N = 2**. Do not spawn more agents than N.

## 2. Run native best-of-n

Start N git worktrees (`claude --worktree <name>`), one per model (`--model`), and compare the results. Setup scripts: `.cursor/worktrees.json` (`setup-worktree-unix.sh` / `setup-worktree-windows.ps1`). They copy `*.env.example` only.

Models come from the `--model` flag (cloud or the user’s local Ollama override). See `docs/LOCAL_MODELS.md` — do not invent API keys.

## 3. Android serial isolation

When racing Android instrumented work across worktrees, set a **distinct** `ANDROID_SERIAL` (or `ANDROID_SERIAL_<worktree>`) per runner so `adb` never targets another agent’s emulator. Example: worktree A → `emulator-5554`, worktree B → `emulator-5556`. Do not share one serial across N runners. Skip `/emulator` races when only one KVM slot exists (`check-local-compute`).

## 4. Apply the winner

Keep one worktree. Remove extras when done. Parallel-lock leftovers under `.cursor/worktrees/` (not Cursor native worktrees): `python3 scripts/agent-run.py gc-worktrees -- --apply`. Run `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` on the winner.

Begin now.

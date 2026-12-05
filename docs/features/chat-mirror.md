# Feature: chat-mirror

> A readable side copy of each Claude Code session, so a new session (any model) starts with the earlier conversation.

## Acceptance criteria

- ✅ `UserPromptSubmit`, `PostToolUse` and `Stop` hooks append new transcript turns to `.agent/chat-mirror/<session_id>.md` (incremental, no duplicates, partial lines wait)
- ✅ Thinking blocks, tool result bodies, sub-agent traffic and `<system-reminder>` blocks are not mirrored
- ✅ `SessionStart` injects the tail (default 9000 chars, under the hook output cap) of the most recent mirror from a different session, plus the full path and other recent session paths
- ✅ Every hook is fail-open (exit 0) and never blocks a session

## Container map

| Layer | Path |
|-------|------|
| Logic | `scripts/chat-mirror.py` |
| Wiring | `.claude/settings.json` (hooks) |
| Output (gitignored) | `.agent/chat-mirror/` |
| Tests | `tests/test_chat_mirror.py` |
## Tests

- Automated: yes — rendering filters, incremental append, partial line, rewrite recovery, inject selection and truncation, fail-open stdin

## Fallback validation

- Why tests are not feasible: N/A
- Command: `python3 -m pytest tests/test_chat_mirror.py -q`
- Manual smoke: `echo '{"session_id":"x","transcript_path":"<path to .jsonl>"}' | python3 scripts/chat-mirror.py update`, then `echo '{"session_id":"y"}' | python3 scripts/chat-mirror.py inject`

## Smoke scenario

Create a temporary JSONL transcript with a user turn and an assistant text reply. Run `python3 scripts/chat-mirror.py update` with that transcript and session `x`, then run `python3 scripts/chat-mirror.py inject` with session `y`. Confirm the injected context contains the earlier conversation and the full mirror path, without tool-result bodies or system reminders. Run the same update twice and confirm no turn is duplicated.

## Known limits

- Injection only covers the most recent other session by mtime; two concurrent sessions can race for "most recent".
- The mirror holds pasted chat text, so it stays gitignored. Do not commit `.agent/chat-mirror/`.
- Cursor (`.cursor/hooks.json`) is not wired; its transcript format differs.

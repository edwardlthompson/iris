#!/usr/bin/env python3
"""Chat mirror: a readable side copy of each Claude Code session, carried into new sessions.

Modes (hook JSON arrives on stdin; every mode is fail-open and exits 0):

  update  UserPromptSubmit / PostToolUse / Stop hooks. Reads only the NEW complete
          lines of the session transcript (JSONL) and appends readable text to
          .agent/chat-mirror/<session_id>.md. Thinking blocks, tool output bodies
          and sub-agent (sidechain) traffic are left out on purpose.

  inject  SessionStart hook. Prints hookSpecificOutput.additionalContext with the
          tail of the most recently updated mirror from a DIFFERENT session, so a
          fresh session (any model) starts with the earlier conversation in context.

Env overrides: CHAT_MIRROR_INJECT_CHARS (default 9000), CHAT_MIRROR_TEXT_CAP (default 20000).
"""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MIRROR_DIR = ROOT / ".agent" / "chat-mirror"
STATE_FILE = MIRROR_DIR / "state.json"
INJECT_CHARS = int(os.environ.get("CHAT_MIRROR_INJECT_CHARS", "9000"))
TEXT_CAP = int(os.environ.get("CHAT_MIRROR_TEXT_CAP", "20000"))
HIDDEN_PREFIXES = ("<system-reminder>",)
TOOL_INPUT_CAP = 160
INJECT_LIST_MAX = 4


def _cap(text: str, limit: int) -> str:
    return (
        text
        if len(text) <= limit
        else text[:limit] + f"\n[... {len(text) - limit} chars cut ...]"
    )


def _safe_id(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "", raw or "")[:120] or "unknown"


def _ts(raw: object) -> str:
    text = str(raw or "")
    return text[:19].replace("T", " ") if text else "?"


def _tool_summary(tool_input: object) -> str:
    try:
        text = json.dumps(tool_input, ensure_ascii=False)
    except (TypeError, ValueError):
        text = str(tool_input)
    text = text.replace("\n", " ")
    return text if len(text) <= TOOL_INPUT_CAP else text[:TOOL_INPUT_CAP] + "..."


def render_record(rec: dict, last_role: str) -> tuple[str, str]:
    """Return (markdown chunk, role to remember). Empty chunk means nothing to show."""
    role = rec.get("type")
    if role not in ("user", "assistant") or rec.get("isSidechain"):
        return "", last_role
    content = (rec.get("message") or {}).get("content")
    if isinstance(content, str):
        blocks: list = [{"type": "text", "text": content}]
    elif isinstance(content, list):
        blocks = content
    else:
        return "", last_role
    parts: list[str] = []
    for block in blocks:
        if not isinstance(block, dict):
            continue
        kind = block.get("type")
        if kind == "text":
            text = (block.get("text") or "").strip()
            if not text or text.startswith(HIDDEN_PREFIXES):
                continue
            parts.append(_cap(text, TEXT_CAP))
        elif kind == "tool_use" and role == "assistant":
            parts.append(
                f"- tool `{block.get('name', '?')}`: {_tool_summary(block.get('input'))}"
            )
    if not parts:
        return "", last_role
    out = ""
    if role != last_role:
        label = "User" if role == "user" else "Assistant"
        out += f"\n## {label} · {_ts(rec.get('timestamp'))}\n\n"
    out += "\n\n".join(parts) + "\n"
    return out, role


def _load_state() -> dict:
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save_state(state: dict) -> None:
    tmp = STATE_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    os.replace(tmp, STATE_FILE)


def _read_new_lines(path: Path, start: int) -> tuple[list[str], int]:
    """Read complete lines after byte offset `start`; a half-written last line waits for next call."""
    with open(path, "rb") as fh:
        fh.seek(start)
        data = fh.read()
    cut = data.rfind(b"\n")
    if cut < 0:
        return [], start
    chunk = data[: cut + 1]
    return chunk.decode("utf-8", "replace").splitlines(), start + len(chunk)


def update(payload: dict) -> None:
    transcript = Path(str(payload.get("transcript_path") or ""))
    if not transcript.is_file():
        return
    sid = _safe_id(str(payload.get("session_id") or transcript.stem))
    state = _load_state()
    st = state.get(sid, {"offset": 0, "last_role": ""})
    if transcript.stat().st_size < st["offset"]:
        st = {
            "offset": 0,
            "last_role": "",
        }  # transcript was rewritten: render from scratch
    lines, new_offset = _read_new_lines(transcript, st["offset"])
    if not lines:
        return
    fresh = st["offset"] == 0
    chunks: list[str] = []
    if fresh:
        chunks.append(
            f"# Chat mirror · session {sid}\n\nSource transcript: {transcript}\n"
        )
    last_role = st["last_role"]
    for line in lines:
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        if not isinstance(rec, dict):
            continue
        chunk, last_role = render_record(rec, last_role)
        if chunk:
            chunks.append(chunk)
    MIRROR_DIR.mkdir(parents=True, exist_ok=True)
    target = MIRROR_DIR / f"{sid}.md"
    with open(target, "w" if fresh else "a", encoding="utf-8", newline="\n") as fh:
        fh.write("".join(chunks))
    state[sid] = {"offset": new_offset, "last_role": last_role}
    _save_state(state)


def inject(payload: dict) -> None:
    if not MIRROR_DIR.is_dir():
        return
    current = _safe_id(str(payload.get("session_id") or ""))
    candidates = [
        p for p in MIRROR_DIR.glob("*.md") if p.stem != current and p.stat().st_size > 0
    ]
    if not candidates:
        return
    candidates.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    latest = candidates[0]
    rel = latest.relative_to(ROOT).as_posix()
    text = latest.read_text(encoding="utf-8", errors="replace")
    tail = text
    if len(text) > INJECT_CHARS:
        tail = text[-INJECT_CHARS:]
        cut = tail.find("\n## ")
        if cut != -1:
            tail = tail[cut + 1 :]
        tail = f"[... earlier part omitted; full copy in {rel} ...]\n\n" + tail
    others = (
        ", ".join(p.relative_to(ROOT).as_posix() for p in candidates[1:INJECT_LIST_MAX])
        or "none"
    )
    context = (
        "Chat mirror: the most recent earlier Claude Code session in this repo, carried over "
        "automatically so this model has the prior conversation. "
        f"Full copy: {rel}. Other recent sessions: {others}. Read those files for older history.\n\n"
        + tail
    )
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "SessionStart",
                    "additionalContext": context,
                }
            }
        )
    )


def main(argv: list[str]) -> int:
    mode = argv[1] if len(argv) > 1 else ""
    raw = sys.stdin.read() if not sys.stdin.isatty() else ""
    try:
        payload = json.loads(raw) if raw.strip() else {}
        if not isinstance(payload, dict):
            payload = {}
    except ValueError:
        payload = {}
    try:
        if mode == "update":
            update(payload)
        elif mode == "inject":
            inject(payload)
        else:
            sys.stderr.write("usage: chat-mirror.py update|inject\n")
    except Exception as exc:  # noqa: BLE001 - fail-open: a mirror problem must never block a session
        sys.stderr.write(f"chat-mirror: {exc}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

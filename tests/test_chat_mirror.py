"""Tests for scripts/chat-mirror.py (Claude Code chat mirror + SessionStart injection)."""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "chat-mirror.py"


@pytest.fixture()
def cm(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("chat_mirror", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mirror = tmp_path / ".agent" / "chat-mirror"
    monkeypatch.setattr(mod, "ROOT", tmp_path)
    monkeypatch.setattr(mod, "MIRROR_DIR", mirror)
    monkeypatch.setattr(mod, "STATE_FILE", mirror / "state.json")
    return mod


def _user(text, ts="2026-12-03T10:00:00.000Z"):
    return {
        "type": "user",
        "timestamp": ts,
        "message": {"role": "user", "content": text},
    }


def _assistant(blocks, ts="2026-12-03T10:00:05.000Z"):
    return {
        "type": "assistant",
        "timestamp": ts,
        "message": {"role": "assistant", "content": blocks},
    }


def _write_lines(path: Path, records, trailing_partial: str = ""):
    text = "".join(json.dumps(r) + "\n" for r in records) + trailing_partial
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(text)


def test_render_keeps_text_and_tool_calls_and_drops_noise(cm):
    records = [
        _user("<system-reminder>injected context</system-reminder>"),
        _user("please fix the mirror"),
        _assistant([{"type": "thinking", "thinking": "secret reasoning"}]),
        _assistant(
            [
                {"type": "text", "text": "On it."},
                {"type": "tool_use", "name": "Bash", "input": {"command": "ls"}},
            ]
        ),
        {
            "type": "user",
            "message": {
                "role": "user",
                "content": [{"type": "tool_result", "content": "SECRET_OUTPUT"}],
            },
        },
        {
            "type": "assistant",
            "isSidechain": True,
            "message": {
                "role": "assistant",
                "content": [{"type": "text", "text": "subagent chatter"}],
            },
        },
    ]
    out = ""
    last = ""
    for rec in records:
        chunk, last = cm.render_record(rec, last)
        out += chunk
    assert "please fix the mirror" in out
    assert "On it." in out
    assert "tool `Bash`" in out
    assert "injected context" not in out
    assert "secret reasoning" not in out
    assert "SECRET_OUTPUT" not in out
    assert "subagent chatter" not in out


def test_update_is_incremental_and_skips_partial_line(cm, tmp_path):
    transcript = tmp_path / "s1.jsonl"
    _write_lines(
        transcript, [_user("first question")], trailing_partial='{"type": "assis'
    )
    payload = {"session_id": "sess-A", "transcript_path": str(transcript)}

    cm.update(payload)
    target = cm.MIRROR_DIR / "sess-A.md"
    first = target.read_text(encoding="utf-8")
    assert "first question" in first
    assert first.count("first question") == 1

    # complete the partial line and add a reply; only the new content should be appended
    with open(transcript, "a", encoding="utf-8") as fh:
        fh.write(
            'tant", "timestamp": "2026-12-03T10:00:09Z", "message": {"role": "assistant", "content": [{"type": "text", "text": "answer one"}]}}\n'
        )
    cm.update(payload)
    cm.update(payload)  # no new lines: must not duplicate anything

    final = target.read_text(encoding="utf-8")
    assert final.count("first question") == 1
    assert final.count("answer one") == 1
    assert final.startswith("# Chat mirror")


def test_update_recovers_when_transcript_shrinks(cm, tmp_path):
    transcript = tmp_path / "s2.jsonl"
    _write_lines(
        transcript,
        [_user("old long history line one"), _user("old long history line two")],
    )
    payload = {"session_id": "sess-B", "transcript_path": str(transcript)}
    cm.update(payload)
    transcript.write_text(json.dumps(_user("rewritten")) + "\n", encoding="utf-8")
    cm.update(payload)
    text = (cm.MIRROR_DIR / "sess-B.md").read_text(encoding="utf-8")
    assert "rewritten" in text
    assert "old long history" not in text


def test_inject_uses_latest_other_session_and_excludes_current(cm, tmp_path):
    cm.MIRROR_DIR.mkdir(parents=True)
    older = cm.MIRROR_DIR / "old-session.md"
    older.write_text("# old\n\n## User · x\n\nolder words\n", encoding="utf-8")
    newer = cm.MIRROR_DIR / "new-session.md"
    newer.write_text("# new\n\n## User · y\n\nNEWER_MARKER\n", encoding="utf-8")
    current = cm.MIRROR_DIR / "current-session.md"
    current.write_text("# cur\n\nCURRENT_ONLY\n", encoding="utf-8")
    os.utime(older, (1, 1))
    os.utime(newer, (2, 2))
    os.utime(current, (3, 3))  # most recent of all, but it is the session starting now

    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        cm.inject({"session_id": "current-session"})
    out = json.loads(buf.getvalue())
    ctx = out["hookSpecificOutput"]["additionalContext"]
    assert out["hookSpecificOutput"]["hookEventName"] == "SessionStart"
    assert "NEWER_MARKER" in ctx
    assert "CURRENT_ONLY" not in ctx
    assert "old-session.md" in ctx  # listed as other recent session


def test_inject_is_silent_when_no_mirror(cm):

    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        cm.inject({"session_id": "anything"})
    assert buf.getvalue() == ""


def test_inject_truncates_to_tail_with_pointer(cm, monkeypatch):

    monkeypatch.setattr(cm, "INJECT_CHARS", 300)
    cm.MIRROR_DIR.mkdir(parents=True)
    body = (
        "# s\n\n"
        + "\n## User · t\n\nfiller " * 200
        + "\n## User · t\n\nLAST_TURN_MARKER\n"
    )
    f = cm.MIRROR_DIR / "big.md"
    f.write_text(body, encoding="utf-8")
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        cm.inject({"session_id": "other"})
    ctx = json.loads(buf.getvalue())["hookSpecificOutput"]["additionalContext"]
    assert "LAST_TURN_MARKER" in ctx
    assert "earlier part omitted" in ctx
    assert len(ctx) < 300 + 1000  # tail stays bounded


def test_main_is_fail_open_on_bad_stdin(cm, monkeypatch, capsys):
    monkeypatch.setattr("sys.stdin", io.StringIO("not json"))
    assert cm.main(["chat-mirror.py", "update"]) == 0

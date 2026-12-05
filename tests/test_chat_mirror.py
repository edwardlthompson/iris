"""Tests for scripts/chat-mirror.py (Claude Code chat mirror + SessionStart injection).

Stdlib unittest on purpose: scripts/check-bootstrap-engine.sh runs
`unittest discover` over tests/ in environments without pytest.
"""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "chat-mirror.py"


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


class ChatMirrorTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp_path = Path(tmp.name)
        spec = importlib.util.spec_from_file_location("chat_mirror", SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mirror = self.tmp_path / ".agent" / "chat-mirror"
        for name, value in (
            ("ROOT", self.tmp_path),
            ("MIRROR_DIR", mirror),
            ("STATE_FILE", mirror / "state.json"),
        ):
            patch = mock.patch.object(mod, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.cm = mod

    def test_render_keeps_text_and_tool_calls_and_drops_noise(self):
        cm = self.cm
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
        self.assertIn("please fix the mirror", out)
        self.assertIn("On it.", out)
        self.assertIn("tool `Bash`", out)
        self.assertNotIn("injected context", out)
        self.assertNotIn("secret reasoning", out)
        self.assertNotIn("SECRET_OUTPUT", out)
        self.assertNotIn("subagent chatter", out)

    def test_update_is_incremental_and_skips_partial_line(self):
        cm = self.cm
        transcript = self.tmp_path / "s1.jsonl"
        _write_lines(
            transcript, [_user("first question")], trailing_partial='{"type": "assis'
        )
        payload = {"session_id": "sess-A", "transcript_path": str(transcript)}

        cm.update(payload)
        target = cm.MIRROR_DIR / "sess-A.md"
        first = target.read_text(encoding="utf-8")
        self.assertIn("first question", first)
        self.assertEqual(first.count("first question"), 1)

        # complete the partial line and add a reply; only the new content should be appended
        with open(transcript, "a", encoding="utf-8") as fh:
            fh.write(
                'tant", "timestamp": "2026-12-03T10:00:09Z", "message": {"role": "assistant", "content": [{"type": "text", "text": "answer one"}]}}\n'
            )
        cm.update(payload)
        cm.update(payload)  # no new lines: must not duplicate anything

        final = target.read_text(encoding="utf-8")
        self.assertEqual(final.count("first question"), 1)
        self.assertEqual(final.count("answer one"), 1)
        self.assertTrue(final.startswith("# Chat mirror"))

    def test_update_recovers_when_transcript_shrinks(self):
        cm = self.cm
        transcript = self.tmp_path / "s2.jsonl"
        _write_lines(
            transcript,
            [_user("old long history line one"), _user("old long history line two")],
        )
        payload = {"session_id": "sess-B", "transcript_path": str(transcript)}
        cm.update(payload)
        transcript.write_text(json.dumps(_user("rewritten")) + "\n", encoding="utf-8")
        cm.update(payload)
        text = (cm.MIRROR_DIR / "sess-B.md").read_text(encoding="utf-8")
        self.assertIn("rewritten", text)
        self.assertNotIn("old long history", text)

    def test_inject_uses_latest_other_session_and_excludes_current(self):
        cm = self.cm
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
        self.assertEqual(out["hookSpecificOutput"]["hookEventName"], "SessionStart")
        self.assertIn("NEWER_MARKER", ctx)
        self.assertNotIn("CURRENT_ONLY", ctx)
        self.assertIn("old-session.md", ctx)  # listed as other recent session

    def test_inject_is_silent_when_no_mirror(self):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            self.cm.inject({"session_id": "anything"})
        self.assertEqual(buf.getvalue(), "")

    def test_inject_truncates_to_tail_with_pointer(self):
        cm = self.cm
        cm.MIRROR_DIR.mkdir(parents=True)
        body = (
            "# s\n\n"
            + "\n## User · t\n\nfiller " * 200
            + "\n## User · t\n\nLAST_TURN_MARKER\n"
        )
        f = cm.MIRROR_DIR / "big.md"
        f.write_text(body, encoding="utf-8")
        buf = io.StringIO()
        with mock.patch.object(cm, "INJECT_CHARS", 300):
            with contextlib.redirect_stdout(buf):
                cm.inject({"session_id": "other"})
        ctx = json.loads(buf.getvalue())["hookSpecificOutput"]["additionalContext"]
        self.assertIn("LAST_TURN_MARKER", ctx)
        self.assertIn("earlier part omitted", ctx)
        self.assertLess(len(ctx), 300 + 1000)  # tail stays bounded

    def test_main_is_fail_open_on_bad_stdin(self):
        quiet = io.StringIO()
        with mock.patch("sys.stdin", io.StringIO("not json")):
            with contextlib.redirect_stdout(quiet), contextlib.redirect_stderr(quiet):
                self.assertEqual(self.cm.main(["chat-mirror.py", "update"]), 0)

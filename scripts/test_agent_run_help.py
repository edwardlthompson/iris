"""agent-run.py <script> --help prints that script's usage and runs nothing."""
from __future__ import annotations

import contextlib
import importlib.util
import io
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("agent_run", HERE / "agent-run.py")
agent_run = importlib.util.module_from_spec(_spec)
assert _spec.loader is not None
_spec.loader.exec_module(agent_run)


class AgentRunHelpTest(unittest.TestCase):
    def run_main(self, argv: list[str]) -> tuple[int, str, mock.Mock]:
        out = io.StringIO()
        runner = mock.Mock(return_value=0)
        with mock.patch.object(agent_run.sys, "argv", ["agent-run.py", *argv]), \
                mock.patch.object(agent_run, "run_script", runner), \
                contextlib.redirect_stdout(out):
            code = agent_run.main()
        return code, out.getvalue(), runner

    def test_help_after_a_script_name_runs_nothing(self) -> None:
        code, text, runner = self.run_main(["watch-agent-gates", "--help"])
        runner.assert_not_called()
        self.assertEqual(code, 0)
        self.assertIn("watch-agent-gates", text)

    def test_short_help_flag_also_runs_nothing(self) -> None:
        _, _, runner = self.run_main(["check-repo-hygiene", "-h"])
        runner.assert_not_called()

    def test_usage_is_the_leading_comment_block_of_the_script(self) -> None:
        usage = agent_run.script_usage("watch-agent-gates")
        self.assertIsNotNone(usage)
        assert usage is not None
        self.assertNotIn("#!", usage)
        self.assertTrue(usage.strip())

    def test_unknown_script_with_help_reports_it(self) -> None:
        code, _, runner = self.run_main(["no-such-script", "--help"])
        runner.assert_not_called()
        self.assertEqual(code, 1)

    def test_plain_invocation_still_runs_the_script(self) -> None:
        _, _, runner = self.run_main(["check-repo-hygiene", "--json"])
        runner.assert_called_once_with("check-repo-hygiene", ["--json"])


if __name__ == "__main__":
    unittest.main()

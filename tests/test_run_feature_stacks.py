"""Tests for run_feature_stacks missing-dep hints and skip propagation."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "scripts" / "lib"
if str(LIB) not in sys.path:
    sys.path.insert(0, str(LIB))

import run_feature_stacks as rfs  # noqa: E402


class RunFeatureStacksTests(unittest.TestCase):
    def test_missing_dependency_hints(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "examples" / "web").mkdir(parents=True)
            (root / "examples" / "web" / "package.json").write_text("{}", encoding="utf-8")
            (root / "examples" / "python").mkdir(parents=True)
            (root / "examples" / "python" / "pyproject.toml").write_text("[project]\nname='x'\n", encoding="utf-8")
            hints = rfs.missing_dependency_hints(root, ["web", "python"])
            self.assertEqual(len(hints), 2)
            self.assertIn("examples/web/node_modules", hints[0])
            self.assertIn("examples/python/.venv", hints[1])

    def test_parent_skip_file_propagation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            skip_out = Path(tmp) / "parent.skips"

            def fake_run_child(stack, extra, env, skip_file=None):
                if skip_file is not None:
                    skip_file.write_text(f"Skipping {stack} gate (missing tool)\n", encoding="utf-8")
                return stack, 0, f"ran {stack}\n", [f"Skipping {stack} gate (missing tool)"]

            with (
                patch.object(rfs, "discover_stacks", return_value=["rust", "go"]),
                patch.object(rfs, "recommended_stack_slots", return_value=2),
                patch.object(rfs, "run_child", side_effect=fake_run_child),
                patch.dict(os.environ, {"FEATURE_GATE_PARENT_SKIP_FILE": str(skip_out)}),
            ):
                rc = rfs.main([])
            self.assertEqual(rc, 0)
            lines = skip_out.read_text(encoding="utf-8").splitlines()
            self.assertEqual(
                lines,
                ["Skipping rust gate (missing tool)", "Skipping go gate (missing tool)"],
            )


if __name__ == "__main__":
    unittest.main()

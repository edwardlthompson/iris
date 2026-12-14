"""_svg_fill_to_android_vector must never fall back to the old triangle mark (BUILD_PLAN row 50)."""

import importlib.util
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location(
    "sync_design_tokens", ROOT / "scripts" / "sync-design-tokens.py"
)
sync = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(sync)
OLD_TRIANGLE = "M16 40 L32 16 L48 40 Z"


class SvgFillToVectorTests(unittest.TestCase):
    def test_converts_a_filled_path_and_never_draws_the_triangle(self):
        svg = (
            '<svg viewBox="0 0 64 64"><rect fill="#1a1a2e" width="64" height="64"/>'
            '<path d="M4 4 L60 4 L32 60 Z" fill="#e94560"/></svg>'
        )
        out = sync._svg_fill_to_android_vector(svg)
        self.assertIn("M4 4 L60 4 L32 60 Z", out)
        self.assertNotIn(OLD_TRIANGLE, out)

    def test_refuses_a_mark_with_no_filled_path(self):
        with self.assertRaises(ValueError):
            sync._svg_fill_to_android_vector('<svg viewBox="0 0 64 64"><circle r="4"/></svg>')

    def test_the_old_triangle_fallback_is_gone_from_the_script(self):
        source = (ROOT / "scripts" / "sync-design-tokens.py").read_text(encoding="utf-8")
        self.assertNotIn(OLD_TRIANGLE, source)


if __name__ == "__main__":
    unittest.main()

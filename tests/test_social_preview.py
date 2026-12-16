"""Social preview SVG uses design-token colors."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

LIB = Path(__file__).resolve().parent.parent / "scripts" / "lib"
if str(LIB) not in sys.path:
    sys.path.insert(0, str(LIB))

from social_preview import check_repo  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


class SocialPreviewTests(unittest.TestCase):
    def test_repo(self) -> None:
        self.assertEqual(check_repo(ROOT), [])

    def test_wired(self) -> None:
        text = (ROOT / "scripts" / "validate-bootstrap.sh").read_text(encoding="utf-8")
        self.assertIn("check-social-preview.sh", text)

    def test_readme_leads_with_the_social_preview(self) -> None:
        lines = [line for line in (ROOT / "README.md").read_text(encoding="utf-8").splitlines() if line.strip()]
        self.assertRegex(lines[0], r"^!\[[^\]]+\]\(branding/assets/social-preview\.svg\)$")


if __name__ == "__main__":
    unittest.main()

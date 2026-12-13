"""Brand SVGs must not carry the retired 'Golden Path' name, and the web copies must match their sources."""
from __future__ import annotations

import os
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCAN_TREES = (ROOT / "branding", ROOT / "examples")
SKIP_DIRS = {".git", ".gradle", "build", "dist", "node_modules", "out", "target"}
# Matched on raw bytes: branding/template/social-preview.svg is Windows-1252, not UTF-8,
# and it must still be scanned rather than crash the decode.
RETIRED_NAME = re.compile(rb"golden\s+path", re.IGNORECASE)
# Each examples copy is served from examples/web/public and must stay byte-identical to its source.
EXAMPLE_COPIES = {
    "examples/web/public/favicon.svg": "branding/assets/favicon.svg",
    "examples/web/public/icon.svg": "branding/assets/logo-mark.svg",
    "examples/web/public/logo.svg": "branding/assets/logo-mark.svg",
    "examples/web/public/readme-hero.svg": "branding/assets/readme-hero.svg",
    "examples/web/public/social-preview.svg": "branding/assets/social-preview.svg",
}


def _svgs_under(tree: Path) -> list[Path]:
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(tree):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        found.extend(Path(dirpath, name) for name in sorted(filenames) if name.endswith(".svg"))
    return found


def brand_svgs() -> list[Path]:
    return [path for tree in SCAN_TREES for path in _svgs_under(tree)]


class BrandSvgNameTests(unittest.TestCase):
    def test_scan_covers_the_brand_and_example_svgs(self) -> None:
        # A silent empty scan would pass the name check for the wrong reason.
        found = {path.relative_to(ROOT).as_posix() for path in brand_svgs()}
        for rel in (
            "branding/assets/favicon.svg",
            "branding/assets/logo-lockup.svg",
            "branding/assets/logo-wordmark.svg",
            "branding/assets/readme-hero.svg",
            "examples/web/public/favicon.svg",
        ):
            with self.subTest(rel=rel):
                self.assertIn(rel, found)

    def test_no_golden_path_name_in_brand_svgs(self) -> None:
        offenders = []
        for path in brand_svgs():
            if RETIRED_NAME.search(path.read_bytes()):
                offenders.append(path.relative_to(ROOT).as_posix())
        self.assertEqual(
            offenders,
            [],
            "retired 'Golden Path' name still in brand SVGs: " + ", ".join(offenders),
        )

    def test_examples_copies_match_branding_sources(self) -> None:
        for copy, source in EXAMPLE_COPIES.items():
            with self.subTest(copy=copy):
                self.assertEqual((ROOT / copy).read_bytes(), (ROOT / source).read_bytes())


if __name__ == "__main__":
    unittest.main()

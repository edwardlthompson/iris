"""Release Please changelog types and RP workflow hygiene."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class ReleasePleaseHygieneTests(unittest.TestCase):
    def test_docs_and_chore_do_not_bump(self) -> None:
        cfg = json.loads(
            (ROOT / "release-please-config.json").read_text(encoding="utf-8")
        )
        sections = {item["type"]: item for item in cfg["changelog-sections"]}
        self.assertIn("feat", sections)
        self.assertIn("fix", sections)
        # docs/chore/ci/test are path-filtered + hidden — no version bump noise
        for kind in ("docs", "chore", "ci", "test"):
            self.assertIn(kind, sections)
            self.assertTrue(sections[kind].get("hidden"), kind)
        self.assertIn("docs/**", cfg.get("exclude-paths") or [])

    def test_release_please_runs_dependency_review(self) -> None:
        text = (ROOT / ".github/workflows/release-please.yml").read_text(
            encoding="utf-8"
        )
        self.assertIn("actions/dependency-review-action@v5", text)
        self.assertIn("checks: write", text)
        self.assertIn("name='Dependency Review'", text)

    def test_release_please_leaves_template_version_files_alone(self) -> None:
        # The app's release version (manifest) is separate from the parent template version (.template-version).
        # The app bumps its own app-version.js through extra-files; release-please must never bump .template-version.
        cfg = json.loads(
            (ROOT / "release-please-config.json").read_text(encoding="utf-8")
        )
        extra = cfg["packages"]["."].get("extra-files", [])
        paths = [e if isinstance(e, str) else str(e.get("path", "")) for e in extra]
        self.assertFalse(any("template-version" in p for p in paths), paths)
        manifest = json.loads(
            (ROOT / ".release-please-manifest.json").read_text(encoding="utf-8")
        )
        self.assertRegex(manifest["."], r"^\d+\.\d+\.\d+$")
        workflow = (ROOT / ".github" / "workflows" / "release-please.yml").read_text(
            encoding="utf-8"
        )
        self.assertNotIn("sync-template-version.sh", workflow)
        self.assertNotIn("git add .template-version", workflow)
        self.assertIn("changelog_unreleased.py", workflow)

    def test_release_tag_gates_read_the_release_version(self) -> None:
        text = (ROOT / ".github" / "workflows" / "release.yml").read_text(
            encoding="utf-8"
        )
        self.assertGreaterEqual(text.count(".release-please-manifest.json"), 3)

    def test_session_state_json_gitignored(self) -> None:
        text = (ROOT / ".gitignore").read_text(encoding="utf-8")
        self.assertIn(".cursor-session-state.json", text)
        hygiene = (ROOT / "scripts/check-repo-hygiene.sh").read_text(encoding="utf-8")
        self.assertIn(".cursor-session-state.json", hygiene)


if __name__ == "__main__":
    unittest.main()

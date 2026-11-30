"""Tests for the upd audit suppression list (scripts/lib/audit_allowlist.py)."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

LIB = Path(__file__).resolve().parent.parent / "scripts" / "lib"
if str(LIB) not in sys.path:
    sys.path.insert(0, str(LIB))

from audit_allowlist import (  # noqa: E402
    ALLOWLIST_FILE,
    load_suppressions,
    parse_suppressions,
    split_findings,
)

TODAY = date(2026, 11, 30)
REPO_ROOT = Path(__file__).resolve().parent.parent


def _vuln(vid: str, package: str) -> dict:
    return {"id": vid, "package": package, "version": "1.0.0", "severity": "Unknown", "summary": "s"}


def _rule(vid: str, package: str, review_by: str = "2027-05-31") -> dict:
    return {"id": vid, "package": package, "reason": "test", "review_by": review_by}


class SplitFindingsTests(unittest.TestCase):
    def test_matching_id_and_package_is_suppressed(self) -> None:
        report = {"vulnerabilities": [_vuln("RUSTSEC-2026-0543", "chrono")]}
        rules = parse_suppressions({"suppressions": [_rule("RUSTSEC-2026-0543", "chrono")]})
        remaining, suppressed = split_findings(report, rules, TODAY)
        self.assertEqual(remaining, [])
        self.assertEqual(len(suppressed), 1)

    def test_same_id_other_package_is_not_suppressed(self) -> None:
        report = {"vulnerabilities": [_vuln("RUSTSEC-2026-0543", "other")]}
        rules = parse_suppressions({"suppressions": [_rule("RUSTSEC-2026-0543", "chrono")]})
        remaining, suppressed = split_findings(report, rules, TODAY)
        self.assertEqual(len(remaining), 1)
        self.assertEqual(suppressed, [])

    def test_expired_rule_stops_suppressing(self) -> None:
        report = {"vulnerabilities": [_vuln("RUSTSEC-2026-0543", "chrono")]}
        rules = parse_suppressions({"suppressions": [_rule("RUSTSEC-2026-0543", "chrono", "2026-11-29")]})
        remaining, _ = split_findings(report, rules, TODAY)
        self.assertEqual(len(remaining), 1)

    def test_unsuppressed_glib_still_fails(self) -> None:
        report = {
            "vulnerabilities": [
                _vuln("GHSA-wrw7-89jp-8q8g", "glib"),
                _vuln("RUSTSEC-2024-0429", "glib"),
                _vuln("RUSTSEC-2026-0543", "chrono"),
            ]
        }
        rules = parse_suppressions({"suppressions": [_rule("RUSTSEC-2026-0543", "chrono")]})
        remaining, suppressed = split_findings(report, rules, TODAY)
        self.assertEqual([v["package"] for v in remaining], ["glib", "glib"])
        self.assertEqual(len(suppressed), 1)

    def test_empty_report_passes(self) -> None:
        self.assertEqual(split_findings({"vulnerabilities": []}, [], TODAY), ([], []))


class LoadSuppressionsTests(unittest.TestCase):
    def test_missing_file_means_no_suppressions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(load_suppressions(Path(tmp)), [])

    def test_reads_allowlist_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            body = {"suppressions": [_rule("RUSTSEC-2024-0370", "proc-macro-error")]}
            (Path(tmp) / ALLOWLIST_FILE).write_text(json.dumps(body), encoding="utf-8")
            loaded = load_suppressions(Path(tmp))
            self.assertEqual(loaded[0].id, "RUSTSEC-2024-0370")
            self.assertEqual(loaded[0].review_by, date(2027, 5, 31))

    def test_repo_allowlist_only_suppresses_unmaintained_notices(self) -> None:
        """The committed list must hold only the five unmaintained notices, never glib."""
        loaded = load_suppressions(REPO_ROOT)
        self.assertEqual(len(loaded), 5)
        self.assertNotIn("glib", {s.package for s in loaded})
        for s in loaded:
            self.assertTrue(s.id.startswith("RUSTSEC-"), s.id)
            self.assertGreaterEqual(s.review_by, TODAY)


if __name__ == "__main__":
    unittest.main()

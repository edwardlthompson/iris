"""Suppression list for `upd audit` findings.

Entries live in `.audit-allowlist.json` at the repo root. A finding is
suppressed only when both its advisory id and its package match an entry
whose `review_by` date has not passed. An expired entry stops suppressing,
so the audit fails again and forces a fresh review.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path

ALLOWLIST_FILE = ".audit-allowlist.json"


@dataclass(frozen=True)
class Suppression:
    id: str
    package: str
    reason: str
    review_by: date


def parse_suppressions(raw: dict) -> list[Suppression]:
    entries = raw.get("suppressions", [])
    return [
        Suppression(
            id=str(e["id"]),
            package=str(e["package"]),
            reason=str(e["reason"]),
            review_by=date.fromisoformat(str(e["review_by"])),
        )
        for e in entries
    ]


def load_suppressions(root: Path) -> list[Suppression]:
    path = root / ALLOWLIST_FILE
    if not path.is_file():
        return []
    return parse_suppressions(json.loads(path.read_text(encoding="utf-8")))


def split_findings(
    report: dict, suppressions: list[Suppression], today: date
) -> tuple[list[dict], list[tuple[dict, Suppression]]]:
    """Return (remaining, suppressed) findings from a `upd audit --format json` report."""
    active = {(s.id, s.package): s for s in suppressions if s.review_by >= today}
    remaining: list[dict] = []
    suppressed: list[tuple[dict, Suppression]] = []
    for vuln in report.get("vulnerabilities", []):
        match = active.get((str(vuln.get("id")), str(vuln.get("package"))))
        if match is None:
            remaining.append(vuln)
        else:
            suppressed.append((vuln, match))
    return remaining, suppressed

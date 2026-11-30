"""Run `upd audit` as JSON and gate on the suppression list."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path


def run_upd_audit(argv: list[str], timeout: int, root: Path) -> int:
    """Run `upd audit` as JSON and fail only on findings not on the suppression list."""
    from agent_run_env import child_env
    from audit_allowlist import load_suppressions, split_findings

    env = child_env()
    resolved = shutil.which(argv[0], path=env.get("PATH"))
    cmd = [resolved, *argv[1:]] if resolved else argv
    try:
        proc = subprocess.run(
            cmd, cwd=root, timeout=timeout, check=False, env=env, capture_output=True, text=True
        )
    except subprocess.TimeoutExpired:
        print(f"FAIL: timeout after {timeout}s: {' '.join(argv)}", file=sys.stderr)
        return 1
    except FileNotFoundError:
        print(f"WARN: command not found: {argv[0]}", file=sys.stderr)
        return 127
    if proc.returncode != 0:
        print(f"FAIL: upd audit exited {proc.returncode}: {proc.stderr.strip()[-400:]}", file=sys.stderr)
        return proc.returncode
    try:
        report = json.loads(proc.stdout)
    except json.JSONDecodeError:
        print("FAIL: upd audit did not return JSON", file=sys.stderr)
        return 1
    if report.get("errors"):
        print(f"FAIL: upd audit reported errors: {report['errors']}", file=sys.stderr)
        return 1
    remaining, suppressed = split_findings(report, load_suppressions(root), date.today())
    for vuln, rule in suppressed:
        print(f"SUPPRESSED {vuln['id']} {vuln['package']} (review by {rule.review_by}): {rule.reason}")
    for vuln in remaining:
        print(
            f"FAIL audit: {vuln['id']} {vuln['package']} {vuln.get('version', '')}: "
            f"{vuln.get('summary', '')}",
            file=sys.stderr,
        )
    return 1 if remaining else 0

"""Sprint smoke payloads: the dry-run probe plan and the written report."""

from __future__ import annotations

import json
from pathlib import Path

from sprint_smoke_map import infer_probes
from sprint_smoke_parse import SmokeSprint


def dry_run_json(sprint: SmokeSprint) -> str:
    mapping = {f"{i.number}": infer_probes(i.task) for i in sprint.agent_auto}
    return json.dumps(
        {"sprint": sprint.title, "complete": sprint.complete, "probes": mapping},
        indent=2,
    )


def write_report(root: Path, payload: dict) -> None:
    out = root / ".cursor" / "sprint-smoke.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

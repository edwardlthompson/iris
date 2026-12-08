#!/usr/bin/env python3
"""afterFileEdit: bi-directional sync between BUILD_PLAN.md and docs/NEWS_INBOX.md."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "lib"))
from sync_news_inbox import sync_files  # noqa: E402


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except Exception:
        return
    raw = str(data.get("file_path") or data.get("path") or "").replace("\\", "/")
    if not raw.endswith(("BUILD_PLAN.md", "docs/NEWS_INBOX.md")):
        return
    sync_files(ROOT)


if __name__ == "__main__":
    main()

"""Bi-directional sync between BUILD_PLAN.md and docs/NEWS_INBOX.md."""
from __future__ import annotations

import re
import sys
from pathlib import Path

from build_plan_tally import apply_tally

LANE_START = "<!-- local-agent-lane:begin -->"
LANE_END = "<!-- local-agent-lane:end -->"
EMPTY_LANE = "_No local agent items._"

BP_ROW = re.compile(
    r"^(?:-\s+)?(?P<status>🔲|✅|❌|⬜)\s+\[(?:AGENT|AUTO|HUMAN|ADB)\](?:\[(?:LOCAL|CLOUD)\])?\s+(?P<body>.+)$"
)
INBOX_OPEN = re.compile(r"^-\s+\[\s\]\s+(?P<body>.+)$")


def _norm(text: str) -> str:
    body = text.split(" — ")[0].split(" Label:")[0]
    body = re.sub(r"^\[P\d\]\s+", "", body.strip())
    body = re.sub(r"\(\[?source\]?\([^)]+\)\)|\([^)]*https?://[^)]+\)", "", body)
    return re.sub(r"\s+", " ", body).strip().lower()


def _extract_lane(bp_text: str) -> tuple[str, str, str]:
    s = bp_text.find(LANE_START)
    e = bp_text.find(LANE_END)
    if s < 0 or e < 0 or e <= s:
        return bp_text, "", ""
    return bp_text[: s + len(LANE_START)], bp_text[s + len(LANE_START) : e], bp_text[e:]


def _format_bp_row(inbox_body: str) -> str:
    title = inbox_body.split(" — ")[0].split(" Label:")[0].strip()
    prio_m = re.search(r"Priority:\s*(P[0-3])", inbox_body, re.I)
    url_m = re.search(r"https?://\S+", inbox_body)
    prio = f"[{prio_m.group(1).upper()}] " if prio_m else ""
    src = f" ([source]({url_m.group(0).rstrip(').')}))" if url_m else ""
    return f"- 🔲 [AGENT][LOCAL] {prio}{title}{src} — scope: docs/NEWS_INBOX.md"


def sync_texts(bp_text: str, inbox_text: str) -> tuple[str, str, dict[str, int]]:
    head, mid, tail = _extract_lane(bp_text)
    if not tail:
        return bp_text, inbox_text, {"checked_in_inbox": 0, "added_to_build_plan": 0}

    bp_lines = [ln for ln in mid.splitlines() if ln.strip() and ln.strip() != EMPTY_LANE]
    done_keys: set[str] = set()
    all_bp_keys: set[str] = set()
    for ln in bp_lines:
        m = BP_ROW.match(ln.strip())
        if not m:
            continue
        k = _norm(m.group("body"))
        all_bp_keys.add(k)
        if m.group("status") == "✅":
            done_keys.add(k)

    checked = 0
    new_inbox_lines: list[str] = []
    open_items: list[str] = []
    for ln in inbox_text.splitlines():
        m = INBOX_OPEN.match(ln.strip())
        if m:
            body = m.group("body").strip()
            k = _norm(body)
            if k in done_keys:
                suffix = "" if "(synced to BUILD_PLAN)" in body else " (synced to BUILD_PLAN)"
                new_inbox_lines.append(f"- [x] {body}{suffix}")
                checked += 1
                continue
            open_items.append(body)
        new_inbox_lines.append(ln)

    added = 0
    for body in open_items:
        k = _norm(body)
        if k not in all_bp_keys:
            bp_lines.append(_format_bp_row(body))
            all_bp_keys.add(k)
            added += 1

    new_mid = "\n" + ("\n".join(bp_lines) if bp_lines else EMPTY_LANE) + "\n"
    new_bp = apply_tally(f"{head}{new_mid}{tail}")
    new_inbox = "\n".join(new_inbox_lines) + ("\n" if inbox_text.endswith("\n") else "")
    return new_bp, new_inbox, {"checked_in_inbox": checked, "added_to_build_plan": added}


def sync_files(root: Path) -> dict[str, int]:
    bp_path = root / "BUILD_PLAN.md"
    inbox_path = root / "docs" / "NEWS_INBOX.md"
    if not bp_path.exists() or not inbox_path.exists():
        return {"checked_in_inbox": 0, "added_to_build_plan": 0}
    bp_old = bp_path.read_text(encoding="utf-8")
    inbox_old = inbox_path.read_text(encoding="utf-8")
    bp_new, inbox_new, stats = sync_texts(bp_old, inbox_old)
    if bp_new != bp_old:
        bp_path.write_text(bp_new, encoding="utf-8")
    if inbox_new != inbox_old:
        inbox_path.write_text(inbox_new, encoding="utf-8")
    return stats


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
    print(sync_files(root))

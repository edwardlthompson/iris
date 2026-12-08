"""Bi-directional sync between BUILD_PLAN.md and FEATURE_LOCAL_LLMS.md."""
from __future__ import annotations

import re
import sys
from pathlib import Path

from build_plan_tally import apply_tally

LANE_START = "<!-- local-agent-lane:begin -->"
LANE_END = "<!-- local-agent-lane:end -->"
EMPTY_LANE = "_No local agent items._"

BP_ROW = re.compile(
    r"^(?:-\s+)?(?P<status>🔲|✅|❌|⬜)\s+\[AGENT\]\[LOCAL\]\s+(?P<body>.+)$"
)
FEAT_ROW = re.compile(
    r"^(?:-\s+)?(?:(?:🔲|\[\s?\]|⬜)\s+)?(?P<body>.+)$"
)


def _norm(text: str) -> str:
    body = text.split(" — scope:")[0]
    body = re.sub(r"^\[P\d\]\s+", "", body.strip())
    return re.sub(r"\s+", " ", body).strip().lower()


def _extract_lane(bp_text: str) -> tuple[str, str, str]:
    s = bp_text.find(LANE_START)
    e = bp_text.find(LANE_END)
    if s < 0 or e < 0 or e <= s:
        return bp_text, "", ""
    head = bp_text[: s + len(LANE_START)]
    mid = bp_text[s + len(LANE_START) : e]
    tail = bp_text[e:]
    return head, mid, tail


def sync_texts(bp_text: str, feat_text: str) -> tuple[str, str, dict[str, int]]:
    head, mid, tail = _extract_lane(bp_text)
    if not tail:
        return bp_text, feat_text, {"removed_from_features": 0, "added_to_build_plan": 0}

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

    removed = 0
    kept_feat_lines: list[str] = []
    open_features: list[str] = []
    for ln in feat_text.splitlines():
        stripped = ln.strip()
        if stripped.startswith(("- ✅", "- ❌", "[x]", "[X]", "✅", "❌")):
            kept_feat_lines.append(ln)
            continue
        m = FEAT_ROW.match(stripped) if stripped.startswith(("- ", "[ ]", "[]", "🔲", "⬜")) else None
        if m and not stripped.startswith(("- **", "- _")):
            body = m.group("body").strip()
            k = _norm(body)
            if k in done_keys:
                removed += 1
                continue
            open_features.append(body)
        kept_feat_lines.append(ln)

    added = 0
    for body in open_features:
        k = _norm(body)
        if k not in all_bp_keys:
            row = body if " — scope:" in body else f"{body} — scope: packages/host/src/, apps/phone/www/"
            bp_lines.append(f"- 🔲 [AGENT][LOCAL] {row}")
            all_bp_keys.add(k)
            added += 1

    new_mid = "\n" + ("\n".join(bp_lines) if bp_lines else EMPTY_LANE) + "\n"
    new_bp = apply_tally(f"{head}{new_mid}{tail}")
    new_feat = "\n".join(kept_feat_lines) + ("\n" if feat_text.endswith("\n") else "")
    return new_bp, new_feat, {"removed_from_features": removed, "added_to_build_plan": added}


def sync_files(root: Path) -> dict[str, int]:
    bp_path = root / "BUILD_PLAN.md"
    feat_path = root / "FEATURE_LOCAL_LLMS.md"
    if not bp_path.exists() or not feat_path.exists():
        return {"removed_from_features": 0, "added_to_build_plan": 0}
    bp_old = bp_path.read_text(encoding="utf-8")
    feat_old = feat_path.read_text(encoding="utf-8")
    bp_new, feat_new, stats = sync_texts(bp_old, feat_old)
    if bp_new != bp_old:
        bp_path.write_text(bp_new, encoding="utf-8")
    if feat_new != feat_old:
        feat_path.write_text(feat_new, encoding="utf-8")
    return stats


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
    print(sync_files(root))

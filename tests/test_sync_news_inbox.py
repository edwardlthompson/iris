import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "lib"))
from sync_news_inbox import sync_texts  # noqa: E402

SAMPLE_BP = """# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 0 · LOCAL 0 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **0 open**
<!-- /remaining-tally -->

<!-- local-agent-lane:begin -->
_No local agent items._
<!-- local-agent-lane:end -->
"""

SAMPLE_INBOX = """# News Inbox

- [ ] Audit new MCP release pins — checks server-git. Label: `[AGENT][LOCAL]` · Priority: P2 · https://example.com/mcp
- [ ] Add TLS 1.3 fallback note — handles split packets. Label: `[AGENT][LOCAL]` · Priority: P3 · https://example.com/tls
"""


def test_bidirectional_news_inbox_sync():
    bp1, inbox1, stats1 = sync_texts(SAMPLE_BP, SAMPLE_INBOX)
    assert stats1["added_to_build_plan"] == 2
    assert "Audit new MCP release pins" in bp1
    assert "**2 open**" in bp1

    bp_done = bp1.replace(
        "- 🔲 [AGENT][LOCAL] [P2] Audit new MCP release pins",
        "- ✅ [AGENT][LOCAL] [P2] Audit new MCP release pins",
    )
    bp2, inbox2, stats2 = sync_texts(bp_done, inbox1)
    assert stats2["checked_in_inbox"] == 1
    assert "- [x] Audit new MCP release pins" in inbox2
    assert "(synced to BUILD_PLAN)" in inbox2
    assert "- [ ] Add TLS 1.3 fallback note" in inbox2
    assert "**1 open**" in bp2

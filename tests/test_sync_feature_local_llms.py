import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "lib"))
from sync_feature_local_llms import sync_texts  # noqa: E402

SAMPLE_BP = """# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 0 · LOCAL 0 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **0 open**
<!-- /remaining-tally -->

<!-- local-agent-lane:begin -->
_No local agent items._
<!-- local-agent-lane:end -->
"""

SAMPLE_FEAT = """# Local LLM Features

[ ] Add Ollama GGUF quantization selector
- 🔲 Add local KV-cache memory estimator
"""


def test_bidirectional_sync():
    bp1, feat1, stats1 = sync_texts(SAMPLE_BP, SAMPLE_FEAT)
    assert stats1["added_to_build_plan"] == 2
    assert "Add Ollama GGUF quantization selector" in bp1
    assert "**2 open**" in bp1

    bp_done = bp1.replace(
        "- 🔲 [AGENT][LOCAL] Add Ollama GGUF quantization selector",
        "- ✅ [AGENT][LOCAL] Add Ollama GGUF quantization selector",
    )
    bp2, feat2, stats2 = sync_texts(bp_done, feat1)
    assert stats2["removed_from_features"] == 1
    assert "Add Ollama GGUF quantization selector" not in feat2
    assert "Add local KV-cache memory estimator" in feat2
    assert "**1 open**" in bp2

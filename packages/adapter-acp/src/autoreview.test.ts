import { describe, expect, it } from "vitest";
import { extractAutoReview, formatAutoReviewLabel } from "./autoreview.js";

describe("ACP autoReview metadata (Antigravity CLI 1.5.25+)", () => {
  it("parses auto-approved and escalated tool calls with escalation reasons", () => {
    const approved = extractAutoReview({
      sessionUpdate: "tool_call_update",
      toolCallId: "tc1",
      autoReview: { decision: "approved" },
    });
    expect(approved).toEqual({ status: "auto_approved" });
    expect(formatAutoReviewLabel(approved!)).toBe("Auto-approved");

    const escalated = extractAutoReview({
      sessionUpdate: "tool_call",
      toolCallId: "tc2",
      _meta: { autoReview: { decision: "escalated", reason: "Modifies protected config" } },
    });
    expect(escalated).toEqual({ status: "escalated", reason: "Modifies protected config" });
    expect(formatAutoReviewLabel(escalated!)).toBe("Escalated: Modifies protected config");

    expect(extractAutoReview({ sessionUpdate: "agent_message_chunk" })).toBeNull();
  });
});

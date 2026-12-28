import { describe, expect, it } from "vitest";
import { ClaudeRunError } from "./claude-failure.js";
import { AmbiguousSubmitError } from "./leg-failover.js";
import { classifyQuotaText, QuotaLimitError, quotaFailureFromError } from "./quota-failure.js";

describe("classifyQuotaText", () => {
  it("reads a quota notice as spent credits, and a token stop as tokens", () => {
    const notice = classifyQuotaText("⚠ Quota reached for this model.", "", 1_000);
    expect(notice?.kind).toBe("credits");
    expect(notice?.retryAt).toBeGreaterThan(1_000);
    expect(classifyQuotaText("", "error:max_tokens")?.kind).toBe("tokens");
    expect(classifyQuotaText("prompt is too long: 210000 tokens")?.kind).toBe("tokens");
  });

  it("reads provider quota wording as credits, and ignores an ordinary error", () => {
    expect(classifyQuotaText("LiteLLM pool error (429): insufficient quota")?.kind).toBe("credits");
    expect(classifyQuotaText("agent exited (1)")).toBeNull();
    expect(classifyQuotaText("")).toBeNull();
  });
});

describe("quotaFailureFromError", () => {
  it("keeps the partial and tool count from a quota error", () => {
    const err = new QuotaLimitError("credits", "quota reached", 2, 50);
    expect(quotaFailureFromError(err)).toEqual({
      kind: "credits",
      partial: "quota reached",
      toolUses: 2,
      retryAt: 50,
    });
  });

  it("reads a Claude quota failure and skips a submit that may already have been sent", () => {
    const claude = new ClaudeRunError("error:success", "usage limit reached", 0);
    expect(quotaFailureFromError(claude)?.kind).toBe("credits");
    const billing = new ClaudeRunError(
      "error:success",
      "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due · Pay or renew at https://claude.ai/settings/billing",
      0,
    );
    expect(quotaFailureFromError(billing)).toMatchObject({ kind: "credits", toolUses: 0 });
    expect(quotaFailureFromError(new AmbiguousSubmitError("token limit reached"))).toBeNull();
    expect(quotaFailureFromError(new Error("agent exited (1)"))).toBeNull();
  });
});

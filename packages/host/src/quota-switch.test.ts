import { describe, expect, it } from "vitest";
import { ClaudeRunError } from "./claude-failure.js";
import { ladderInventory, type Quota } from "./model-ladder.js";
import { QuotaLimitError } from "./quota-failure.js";
import { planQuotaSwitch, planQuotaSwitchFromError } from "./quota-switch.js";

const NOW = 1_000_000;
const QUOTA: Quota = {
  cursorLeft: 24,
  groups: { "ag-claudegpt": 66, "ag-gemini": 80 },
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};

const NOTICE =
  "⚠ Third-party quota reached. Please switch to Gemini models or upgrade your subscription to increase your limits. Resets in 2h.";

const pick = () => ladderInventory(QUOTA).find((m) => m.id === "ag:claude")!;

const base = () => ({
  pick: pick(),
  quota: QUOTA,
  now: NOW,
  original: "Fix the login bug and add a test.",
  handoffs: [],
});

describe("planQuotaSwitch", () => {
  it("moves the same prompt on when the quota notice comes before any tool runs", () => {
    const plan = planQuotaSwitch({ ...base(), text: NOTICE, ranTools: false });
    expect(plan?.resume).toBe(false);
    expect(plan?.prompt).toBeNull();
    expect(plan?.holdIds).toEqual(expect.arrayContaining(["ag:claude"]));
    expect(plan?.holdIds).not.toContain("ag:flash");
  });

  it("hands the original request to the next model when work already started", () => {
    const plan = planQuotaSwitch({ ...base(), text: NOTICE, ranTools: true });
    expect(plan?.resume).toBe(true);
    expect(plan?.prompt).toContain("Original request:\nFix the login bug and add a test.");
    expect(plan?.prompt).toContain("Finish the original request as instructed.");
    expect(plan?.prompt).toContain("hit its quota limit");
    expect(plan?.note).toContain("finish the original prompt");
  });

  it("does not treat a long answer that mentions quota as a limit", () => {
    const text = `I checked the quota. ${"The login bug is in the session cookie. ".repeat(40)}`;
    expect(planQuotaSwitch({ ...base(), text, ranTools: false })).toBeNull();
  });

  it("does not switch on a short finished answer that only mentions a limit code", () => {
    const text = "Added retry for 429 responses.";
    expect(planQuotaSwitch({ ...base(), text, ranTools: true })).toBeNull();
  });

  it("holds only the model that hit its token limit, not its whole quota group", () => {
    const plan = planQuotaSwitch({
      ...base(),
      text: "x".repeat(2000),
      stopReason: "max_tokens",
      ranTools: false,
    });
    expect(plan?.holdIds).toEqual(["ag:claude"]);
    expect(plan?.retryAt).toBeLessThan(NOW + 60 * 60_000);
  });

  it("switches on a token stop even when the reply is long", () => {
    const plan = planQuotaSwitch({
      ...base(),
      text: "x".repeat(2000),
      stopReason: "max_tokens",
      ranTools: false,
    });
    expect(plan?.kind).toBe("tokens");
    expect(plan?.resume).toBe(true);
    expect(plan?.prompt).toContain("Fix the login bug and add a test.");
  });
});

describe("planQuotaSwitchFromError", () => {
  it("finishes the original prompt after a pool quota error that already used tools", () => {
    const err = new QuotaLimitError("credits", "LiteLLM pool error (429): quota exceeded", 3);
    const plan = planQuotaSwitchFromError(err, base());
    expect(plan?.resume).toBe(true);
    expect(plan?.prompt).toContain("Original request:\nFix the login bug and add a test.");
    expect(plan?.holdIds).toContain("ag:claude");
  });

  it("keeps the current prompt when Claude refused before any tool ran", () => {
    const err = new ClaudeRunError("error:success", "usage limit reached", 0);
    const plan = planQuotaSwitchFromError(err, base());
    expect(plan?.resume).toBe(false);
    expect(plan?.prompt).toBeNull();
  });

  it("does not switch on an ordinary failure", () => {
    expect(planQuotaSwitchFromError(new Error("agent exited (1)"), base())).toBeNull();
  });

  it("finishes the original prompt when a quota error does not say whether tools ran", () => {
    const plan = planQuotaSwitchFromError(new Error("quota exceeded"), base());
    expect(plan?.resume).toBe(true);
    expect(plan?.prompt).toContain("Original request:\nFix the login bug and add a test.");
    expect(plan?.prompt).toContain("Finish the original request as instructed.");
  });

  it("never triggers a token or quota limit handoff for local ollama models", () => {
    const ollamaPick = {
      ...base().pick,
      id: "ollama:qwen3.5:27b",
      leg: "ollama" as const,
      label: "Local · Qwen",
    };
    expect(
      planQuotaSwitch({
        ...base(),
        pick: ollamaPick,
        text: "",
        stopReason: "length",
        ranTools: true,
      }),
    ).toBeNull();
    expect(
      planQuotaSwitchFromError(new QuotaLimitError("tokens", "max_tokens", 2), {
        ...base(),
        pick: ollamaPick,
      }),
    ).toBeNull();
  });
});

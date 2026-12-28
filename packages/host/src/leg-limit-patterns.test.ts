import { afterEach, describe, expect, it } from "vitest";
import { clearProviderHolds, isProviderExhausted } from "./bot-provider-holds.js";
import { limitKindOf } from "./cli-usage.js";
import { clearCreditHolds } from "./credit-memory.js";
import { ladderInventory, type Quota } from "./model-ladder.js";
import { classifyModelError } from "./openbot-policy.js";
import { classifyQuotaText } from "./quota-failure.js";
import { planQuotaSwitch, planQuotaSwitchFromError } from "./quota-switch.js";
import { outOfTokens, replyHitTokenLimit } from "./token-handoff.js";

const QUOTA: Quota = {
  cursorLeft: 80,
  groups: { "ag-claudegpt": 60, "ag-gemini": 80 },
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};

const NOW = 1_000_000;

afterEach(() => {
  clearCreditHolds();
  clearProviderHolds();
});

const BILLING_AND_QUOTA_SAMPLES: ReadonlyArray<readonly [string, string]> = [
  [
    "claude-subscription",
    "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due · Pay or renew at https://claude.ai/settings/billing",
  ],
  ["claude-credits", "Your credit balance is too low to access the Anthropic API."],
  ["claude-fable", "Fable 5.2 requires usage credits to continue."],
  ["claude-5h", "You've hit your 5-hour limit · resets 3pm"],
  ["cursor-payment", "Add a payment method to continue."],
  ["cursor-free-limit", "free_user_usage_limit reached. Upgrade your plan to continue."],
  ["cursor-usage", "You've hit your usage limit. Switch to another model."],
  [
    "antigravity-quota",
    "⚠ Third-party quota reached. Please switch to Gemini models or upgrade your subscription to increase your limits. Resets in 2h.",
  ],
  ["gemini-cli-resource", "RESOURCE_EXHAUSTED: Quota exceeded for quota metric"],
  ["codex-openai", "You exceeded your current quota, please check your plan and billing details."],
  ["codex-hard-limit", "billing_hard_limit_reached"],
  ["grok-xai", "Status 402 Payment Required: insufficient credits on team account."],
  ["copilot-monthly", "Monthly quota exceeded. No active Copilot subscription."],
  ["kiro-aws", "ServiceQuotaExceededException: monthly request limit reached"],
  ["kiro-throttle", "ThrottlingException: Too many requests"],
  ["dashscope-qwen", "Arrearage: Access denied, please check your overdue-payment status."],
  [
    "venice-402",
    'Venice HTTP 402: {"error":"Insufficient USD or Diem balance to complete request."}',
  ],
  ["acp-quota-rpc", "-32003: Quota exceeded for this pool"],
  ["http-429", "Provider returned 429 rate_limit_exceeded"],
  ["http-529", "529 overloaded_error"],
];

const TOKEN_SAMPLES: ReadonlyArray<readonly [string, string]> = [
  ["anthropic-long", "Error: prompt is too long: 210000 tokens"],
  ["openai-context", "API Error: context_length_exceeded for this model"],
  ["max-output", "error:max_output_tokens"],
  ["too-many-input", "Error: too many input tokens for context window"],
  ["request-too-large", "Error: request too large for maximum context length"],
];

describe("cross-leg limit, billing, and token detection", () => {
  it.each(BILLING_AND_QUOTA_SAMPLES)(
    "classifies %s as a credits/quota switch and moves to the next leg",
    (_name, text) => {
      expect(classifyQuotaText(text, "", NOW)?.kind).toBe("credits");
      expect(limitKindOf(text)).not.toBeNull();
      const pick = ladderInventory(QUOTA).find((m) => m.id === "ag:claude")!;
      const plan = planQuotaSwitch({
        text,
        stopReason: "end_turn",
        ranTools: false,
        pick,
        quota: QUOTA,
        now: NOW,
        original: "Fix the bug.",
        handoffs: [],
      });
      expect(plan?.kind).toBe("credits");
      expect(plan?.holdIds.length).toBeGreaterThan(0);
    },
  );

  it.each(TOKEN_SAMPLES)("classifies %s as a token limit handoff", (_name, text) => {
    expect(classifyQuotaText(text, "", NOW)?.kind).toBe("tokens");
    expect(outOfTokens(new Error(text))).toBe(true);
    expect(replyHitTokenLimit(text, text.startsWith("error:") ? text : "end_turn")).toBe(true);
  });

  it("classifies ACP -32003 thrown error as a failover switch", () => {
    const pick = ladderInventory(QUOTA).find((m) => m.id === "ag:claude")!;
    const plan = planQuotaSwitchFromError(new Error("-32003: Quota exceeded"), {
      pick,
      quota: QUOTA,
      now: NOW,
      original: "Run checks.",
      handoffs: [],
    });
    expect(plan?.kind).toBe("credits");
  });

  it("classifies subscription non-payment as needs_person and provider exhaustion while keeping LiteLLM budget caps separate", () => {
    const sub =
      "Claude Code can't use your Claude subscription, usually because your plan has ended or a payment is past due";
    expect(classifyModelError(sub).kind).toBe("needs_person");
    expect(isProviderExhausted(sub)).toBe(true);
    expect(isProviderExhausted("Arrearage: overdue-payment")).toBe(true);
    expect(isProviderExhausted("LiteLLM 402 budget exhausted")).toBe(false);
  });

  it("never misclassifies ordinary dev replies mentioning 429 or billing", () => {
    const pick = ladderInventory(QUOTA).find((m) => m.id === "ag:claude")!;
    for (const ok of [
      "Added retry for 429 responses.",
      "Updated the billing docs and fixed the checkout form.",
      `I checked the quota logic. ${"Everything passed. ".repeat(40)}`,
    ]) {
      expect(
        planQuotaSwitch({
          text: ok,
          stopReason: "end_turn",
          ranTools: true,
          pick,
          quota: QUOTA,
          now: NOW,
          original: "Review code.",
          handoffs: [],
        }),
      ).toBeNull();
    }
  });
});

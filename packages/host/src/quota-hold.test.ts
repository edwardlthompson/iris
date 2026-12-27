import { afterEach, describe, expect, it } from "vitest";
import { LIMIT_COOLDOWN_MS } from "./cli-usage.js";
import { clearCreditHolds, creditHolds, holdUntil } from "./credit-memory.js";
import { fallbackOrder, ladderInventory, type Quota } from "./model-ladder.js";
import type { AaScores } from "./aa-order.js";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { checkCliReply, quotaGroupIds, quotaNoticeIn } from "./quota-hold.js";

const NOW = 1_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const RESET_AT = NOW + 129 * HOUR + 49 * MINUTE + 5_000;

/** The notice Antigravity printed when its Claude quota ran out. */
const ANTIGRAVITY_NOTICE =
  "⚠ Third-party quota reached. Please switch to Gemini models or upgrade your subscription to increase your limits. Resets in 129h49m5s.";

const QUOTA: Quota = {
  cursorLeft: 24,
  groups: { "ag-claudegpt": 66, "ag-gemini": 80 },
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};

const antigravityClaude = () => ladderInventory(QUOTA).find((m) => m.id === "ag:claude")!;

afterEach(() => clearCreditHolds());

describe("quotaNoticeIn", () => {
  it("reads Antigravity's notice and waits for its reset time", () => {
    expect(quotaNoticeIn(ANTIGRAVITY_NOTICE, NOW)).toEqual({ retryAt: RESET_AT });
  });

  it("reads a notice that follows a line of text in the same reply", () => {
    const reply = `Profiling all 36 local repositories in read-only mode. Once they are collected, I will search for news.\n\n${ANTIGRAVITY_NOTICE}`;
    expect(quotaNoticeIn(reply, NOW)).toEqual({ retryAt: RESET_AT });
  });

  it("reads a notice that has no warning sign when it names a reset time", () => {
    expect(quotaNoticeIn("Third-party quota reached. Resets in 129h49m5s.", NOW)).toEqual({
      retryAt: RESET_AT,
    });
  });

  it("waits the default cooldown when the notice names no reset", () => {
    expect(quotaNoticeIn("⚠ Quota reached for this model.", NOW)).toEqual({
      retryAt: NOW + LIMIT_COOLDOWN_MS.exhausted,
    });
  });

  it("does not read an answer, or a long reply that mentions quota, as a notice", () => {
    expect(quotaNoticeIn("pong", NOW)).toBeNull();
    expect(quotaNoticeIn(`⚠ ${"quota reached in the tests. ".repeat(20)}`, NOW)).toBeNull();
    expect(quotaNoticeIn("The quota reached its limit in my test.", NOW)).toBeNull();
  });
});

describe("checkCliReply", () => {
  it("passes an answer through", () => {
    const check = checkCliReply({
      text: "pong",
      ranTools: false,
      pick: antigravityClaude(),
      quota: QUOTA,
      now: NOW,
    });
    expect(check).toEqual({ kind: "answer" });
  });

  it("holds the models that share the quota, and retries when no tool ran", () => {
    const check = checkCliReply({
      text: ANTIGRAVITY_NOTICE,
      ranTools: false,
      pick: antigravityClaude(),
      quota: QUOTA,
      now: NOW,
    });
    expect(check.kind).toBe("retry");
    if (check.kind !== "retry") return;
    expect(check.holdIds).toEqual(expect.arrayContaining(["ag:claude", "ag:gpt-oss-120b"]));
    expect(check.holdIds).not.toContain("ag:flash");
    expect(check.retryAt).toBe(RESET_AT);
  });

  it("marks a notice after a tool run so the next model finishes the prompt", () => {
    const check = checkCliReply({
      text: ANTIGRAVITY_NOTICE,
      ranTools: true,
      pick: antigravityClaude(),
      quota: QUOTA,
      now: NOW,
    });
    expect(check.kind).toBe("report");
    if (check.kind !== "report") return;
    expect(check.note).toContain("finish the original prompt");
  });
});

describe("a spent quota moves the prompt to the next model", () => {
  it("skips the held models, so the Claude Code model comes first once they are held", () => {
    // Antigravity Claude runs Claude Sonnet 5.5 (AA $10/M), so it is Expensive, not Balanced. It is still in the order
    // while its quota lasts. Once held, the Claude Code model leads the savings band.
    const aa: AaScores = { claude: 60, [canonicalModelKey("Claude Haiku 5.5")]: 48 };
    expect(
      fallbackOrder("balanced", QUOTA, aa).some(
        (m) => m.leg === "antigravity" && m.quota === "ag-claudegpt",
      ),
    ).toBe(true);
    const held = Object.fromEntries(
      quotaGroupIds(antigravityClaude(), QUOTA).map((id) => [id, 100]),
    );
    const after = fallbackOrder("savings", { ...QUOTA, creditsOut: held }, aa);
    expect(after[0]?.id).toBe("claude:haiku-5.5");
    expect(after.some((m) => m.leg === "antigravity" && m.quota === "ag-claudegpt")).toBe(false);
  });
});

describe("holdUntil", () => {
  it("holds a model until the given time, then releases it", () => {
    holdUntil("ag:claude", NOW + 3 * HOUR);
    expect(creditHolds(NOW)).toEqual({ "ag:claude": 180 });
    expect(creditHolds(NOW + 3 * HOUR)).toEqual({});
  });
});

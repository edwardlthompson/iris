import { describe, expect, it } from "vitest";
import {
  archetypeTools,
  buildProposedLedgerRowFromInterview,
  inferBotArchetype,
  ORCHESTRATOR_INTERVIEW_QUESTIONS,
} from "./bot-router.js";
import { LedgerRowSchema } from "./ledger.js";

describe("orchestrator archetype and 5-question interview (S87-08)", () => {
  it("routes PM/orchestrator bots to the orchestrator archetype with all 6 ledger tools", () => {
    expect(inferBotArchetype("You are a project manager who delegates tasks")).toBe("orchestrator");
    expect(archetypeTools("orchestrator").map((t) => t.function.name)).toEqual([
      "ledger_list",
      "ledger_audit",
      "ledger_save",
      "delegate_run",
      "delegate_now",
      "review_worker",
    ]);
    expect(archetypeTools("chat")).toEqual([]);
  });

  it("maps the 5-question interview into a valid proposed-only LedgerRow", () => {
    expect(ORCHESTRATOR_INTERVIEW_QUESTIONS).toHaveLength(5);
    const row = buildProposedLedgerRowFromInterview({
      assigneeBotId: "bot_scout",
      brief: "Check nightly build and summarize failures.",
      allowedToolKinds: "read, search",
      approval: "ask",
      trigger: "0 7 * * *",
      doneWhen: "Summary posted with failing job names",
      tz: "America/New_York",
    });
    expect(LedgerRowSchema.safeParse(row).success).toBe(true);
    expect(row.status).toBe("proposed");
    expect(row.ownerApproved).toBe(false);
    expect(row.routineId).toBeNull();
    expect(row.allowedToolKinds).toEqual(["read", "search"]);
  });
});

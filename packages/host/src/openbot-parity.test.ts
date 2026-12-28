import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clearMidTurnQueue,
  drainMidTurnMessages,
  enqueueMidTurnMessage,
  formatMidTurnSteerBlock,
  getBotLookPaused,
  isMidTurnMessage,
  midTurnIdOf,
  midTurnWords,
  pendingMidTurnCount,
  setBotLookPaused,
  validateCheckInOffer,
} from "./openbot-steer.js";
import {
  classifyModelError,
  offersStandingRule,
  outcomeForModel,
  outcomeForPerson,
  resolveTurnOrigin,
} from "./openbot-policy.js";
import {
  CHIEF_OF_STAFF_DEFAULT,
  evaluateRoutineChecklist,
  formatChiefOfStaffDigest,
  isChiefOfStaffDue,
  listBotFindings,
  recordBotFinding,
  routineParts,
  scheduleWords,
} from "./openbot-routines.js";

describe("OpenBot parity — mid-turn steering & check-in offers", () => {
  it("queues, drains FIFO, wraps for model, and unwraps for UI display", () => {
    clearMidTurnQueue("b-steer");
    const first = enqueueMidTurnMessage("b-steer", "Use TypeScript", "1");
    const second = enqueueMidTurnMessage("b-steer", "Add tests", "2");
    expect(first && isMidTurnMessage(first)).toBe(true);
    expect(second && midTurnIdOf(second.id)).toBe("2");
    expect(pendingMidTurnCount("b-steer")).toBe(2);

    const drained = drainMidTurnMessages("b-steer");
    expect(drained.map((m) => m.text)).toEqual(["Use TypeScript", "Add tests"]);
    expect(pendingMidTurnCount("b-steer")).toBe(0);

    const wrapped = formatMidTurnSteerBlock(drained);
    expect(wrapped).toContain("<system-reminder>");
    expect(wrapped).toContain("Address the message above as you continue this turn.");
    const firstBlock = `${wrapped.split("</system-reminder>\n\n")[0]!}</system-reminder>`;
    expect(midTurnWords(firstBlock)).toBe("Use TypeScript");
  });

  it("validates check-in offers and rejects non-http links", () => {
    expect(validateCheckInOffer({ subject: "  " })).toBeNull();
    expect(
      validateCheckInOffer({
        subject: "Launch brief",
        focus: "Deadline shifts",
        link: "javascript:alert(1)",
      }),
    ).toEqual({ subject: "Launch brief", focus: "Deadline shifts" });
    expect(
      validateCheckInOffer({
        subject: "Repo PRs",
        link: "https://github.com/org/repo/pulls",
      })?.link,
    ).toBe("https://github.com/org/repo/pulls");
  });

  it("tracks paused look state", () => {
    setBotLookPaused("b-look", true, "Rate limit");
    expect(getBotLookPaused("b-look").paused).toBe(true);
    setBotLookPaused("b-look", false);
    expect(getBotLookPaused("b-look").paused).toBe(false);
  });
});

describe("OpenBot parity — policy, standing rules, retry classification", () => {
  it("restricts standing rules for task, closed, and hand_off policies", () => {
    expect(offersStandingRule({ policy: { source: "chat" } })).toBe(true);
    expect(offersStandingRule({ policy: { source: "task" } })).toBe(false);
    expect(offersStandingRule({ policy: { source: "chat", closed: true } })).toBe(false);
    expect(offersStandingRule({ policy: { source: "chat", behaviour: "hand_off" } })).toBe(false);
  });

  it("separates model outcome phrasing from person-facing wording", () => {
    expect(outcomeForModel("denied")).toMatch(/Do not retry/i);
    expect(outcomeForPerson("denied")).toBe("You declined this action");
    expect(resolveTurnOrigin({ askedBy: "argus" })).toBe("peer");
    expect(resolveTurnOrigin({ scheduled: true })).toBe("schedule");
    expect(resolveTurnOrigin({})).toBe("user");
  });

  it("never retries spend-limit or auth failures; retries transient 429/529 with backoff", () => {
    const spend = classifyModelError("429 spend limit reached for this account", 429, 0);
    expect(spend.kind).toBe("needs_person");
    expect(spend.retryable).toBe(false);

    const auth = classifyModelError("Invalid API key", 401, 0);
    expect(auth.kind).toBe("needs_person");
    expect(auth.retryable).toBe(false);

    const throttle = classifyModelError("Too many requests", 429, 0);
    expect(throttle.kind).toBe("temporary");
    expect(throttle.retryable).toBe(true);
    expect(throttle.delayMs).toBe(500);

    const later = classifyModelError("overloaded", 529, 8);
    expect(later.delayMs).toBe(32_000);
  });
});

describe("OpenBot parity — routine checklists, Chief of Staff schedule, findings log", () => {
  it("extracts outermost routine parts and detects unclosed steps", () => {
    const instr = [
      "1. Pull open PRs",
      "   - include drafts",
      "2. Match against release notes",
      "3. Post summary",
    ].join("\n");
    const parts = routineParts(instr);
    expect(parts).toEqual(["Pull open PRs", "Match against release notes", "Post summary"]);

    const partial = evaluateRoutineChecklist(parts, "1. Pull open PRs - Done\n2. Matched PRs");
    expect(partial.complete).toBe(false);
    expect(partial.open).toContain("2. Match against release notes");
    expect(partial.nudge).toContain("Unclosed routine parts");

    const done = evaluateRoutineChecklist(
      parts,
      "1. Pull open PRs: Done\n2. Match against release notes: Skipped (no notes)\n3. Post summary: Done",
    );
    expect(done.complete).toBe(true);
  });

  it("ignores single-item or >10-item data lists", () => {
    expect(routineParts("- only one")).toEqual([]);
    const twelve = Array.from({ length: 12 }, (_, i) => `${i + 1}. item ${i + 1}`).join("\n");
    expect(routineParts(twelve)).toEqual([]);
  });

  it("enforces Chief of Staff schedule defaults and daily look cap", () => {
    expect(CHIEF_OF_STAFF_DEFAULT.briefTime).toBe("08:00");
    expect(scheduleWords(240)).toBe("every 4 hours");
    expect(isChiefOfStaffDue({ looksToday: 8 })).toBe(false);
    expect(isChiefOfStaffDue({ lastLookAt: 1_000, now: 1_000 + 60_000 })).toBe(false);
    expect(isChiefOfStaffDue({ lastLookAt: 1_000, now: 1_000 + 240 * 60_000 })).toBe(true);
  });

  it("persists findings and formats a bounded Chief of Staff digest", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-openbot-"));
    try {
      recordBotFinding(
        {
          botId: "news",
          botName: "News Bot",
          origin: "schedule",
          severity: "info",
          summary: "Scanned 5 feeds with 2 updates.",
        },
        home,
      );
      recordBotFinding(
        {
          botId: "argus",
          botName: "Argus",
          origin: "routine",
          severity: "attention",
          summary: "Unclosed routine part 2.",
        },
        home,
      );
      const list = listBotFindings({ home });
      expect(list).toHaveLength(2);
      const digest = formatChiefOfStaffDigest(list);
      expect(digest).toContain("[ATTN] Argus");
      expect(digest).toContain("[INFO] News Bot");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

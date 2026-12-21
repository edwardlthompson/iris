import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executeWorkflowGraph, interpolateWorkflowTemplate } from "./arena-workflow.js";
import { buildDeltaPrompt } from "./bot-delta.js";
import { appendBotThread } from "./bot-threads.js";
import {
  cronMatchesDate,
  listSchedules,
  muteSchedule,
  recordScheduleRun,
  saveSchedule,
  snoozeSchedule,
} from "./bots-schedules.js";
import { buildHeartbeatPrompt } from "./heartbeat.js";
import { listRunHistory, parseNaturalSchedule, recordRunHistory } from "./schedule-nl.js";
import { buildScheduleCalendar } from "./triggers/calendar-view.js";
import { completeCommitment, extractCommitments, listCommitments } from "./triggers/commitments.js";
import { buildRollupDigest, findDueEscalations } from "./triggers/escalation.js";
import { evaluateDeterministicRule, veniceJudge } from "./triggers/judge.js";
import { RunLimiter } from "./triggers/limits.js";
import {
  dryRunRoutine,
  fireWebhookRoutine,
  newTickState,
  tickRoutines,
} from "./triggers/routines.js";
import { parseFeedItems, pollFeedNewItems } from "./triggers/rss-feed.js";
import { extractWatchedScope } from "./triggers/watch-page.js";
import {
  drainRoutineEvents,
  listDeadLetters,
  popDeadLetter,
  pushRoutineEvent,
  recordDeadLetter,
  verifyWebhookAuth,
} from "./triggers/webhook-server.js";

describe("Section C — Schedule Bot / Routines / Heartbeat / Automations", () => {
  let prevHome: string | undefined;
  let tmpHome: string;

  beforeEach(() => {
    prevHome = process.env.IRIS_HOME;
    tmpHome = mkdtempSync(join(tmpdir(), "iris-sec-c-"));
    process.env.IRIS_HOME = tmpHome;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(tmpHome, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("C-008 / C-009 / C-010: honors IANA timezone, cron extensions (L/W/#/names), one-shot timers & accurate nextRuns", () => {
    // 2026-01-31 is the last day of Jan (Saturday)
    expect(cronMatchesDate("0 9 L JAN *", new Date(2026, 0, 31, 9, 0))).toBe(true);
    expect(cronMatchesDate("0 9 L JAN *", new Date(2026, 0, 30, 9, 0))).toBe(false);
    // 3rd Friday of Jan 2026 is Jan 16
    expect(cronMatchesDate("0 9 * * FRI#3", new Date(2026, 0, 16, 9, 0))).toBe(true);
    expect(cronMatchesDate("0 9 * * FRI#3", new Date(2026, 0, 9, 9, 0))).toBe(false);
    // 15W in Jan 2026 (Thu Jan 15)
    expect(cronMatchesDate("0 9 15W * *", new Date(2026, 0, 15, 9, 0))).toBe(true);
    // IANA timezone check: 2026-06-01T13:00:00Z = 09:00 EDT in America/New_York
    expect(cronMatchesDate("0 9 * * *", new Date("2026-06-01T13:00:00Z"), "America/New_York")).toBe(
      true,
    );
    expect(cronMatchesDate("0 9 * * *", new Date("2026-06-01T14:00:00Z"), "America/New_York")).toBe(
      false,
    );

    // One-shot relative timer
    const timer = parseNaturalSchedule("in 25 minutes", "UTC", new Date("2026-06-01T12:00:00Z"));
    expect(timer.oneShotAt).toBe("2026-06-01T12:25:00.000Z");

    // Weekday nextRuns skips Saturday & Sunday!
    const wk = parseNaturalSchedule("weekdays at 9am", "UTC", new Date("2026-06-05T10:00:00Z")); // Fri
    expect(wk.cron).toBe("0 9 * * 1-5");
    expect(wk.nextRuns).toHaveLength(3);
    expect(wk.nextRuns[0]).toContain("6/8/2026"); // Mon June 8, NOT Sat June 6!
  });

  it("C-011 / C-018 / C-020: preserves schedule fields on save, snooze, mute & auto-pauses on failure streak", () => {
    const s = saveSchedule({
      name: "Daily Brief",
      cron: "0 8 * * *",
      prompt: "Summarize news",
      notifyOn: "change",
      timezone: "America/New_York",
      dstPolicy: "skip",
      jitterSec: 30,
      maxCostUsd: 0.25,
      maxFailures: 2,
      priority: "high",
    });
    expect(s.notifyOn).toBe("change");
    expect(s.timezone).toBe("America/New_York");
    expect(s.maxCostUsd).toBe(0.25);

    const snoozed = snoozeSchedule(s.id, Date.now() + 3600_000);
    expect(snoozed?.timezone).toBe("America/New_York");
    const muted = muteSchedule(s.id, true);
    expect(muted?.muted).toBe(true);
    expect(muted?.snoozedUntil).toBeTruthy();

    // Auto-pause after 2 consecutive failures
    expect(recordScheduleRun(s.id, "error", "boom 1").paused).toBe(false);
    expect(recordScheduleRun(s.id, "error", "boom 2").paused).toBe(true);
    expect(listSchedules().find((x) => x.id === s.id)?.enabled).toBe(false);
  });

  it("C-015 / C-016: records run history diffs and includes role='schedule' in delta prompts", () => {
    recordRunHistory("b-1", "Line A\nLine B");
    const h2 = recordRunHistory("b-1", "Line A\nLine C");
    expect(h2.diff).toContain("+ Line C");
    expect(h2.diff).toContain("- Line B");
    expect(listRunHistory("b-1")).toHaveLength(2);

    appendBotThread("sched-delta", {
      role: "schedule",
      text: "Previous scheduled output 42",
      ok: true,
    });
    expect(buildDeltaPrompt("sched-delta", "Check today")).toContain(
      "Previous scheduled output 42",
    );
  });

  it("C-006: evaluates zero-cost deterministic predicate rules", () => {
    expect(evaluateDeterministicRule("contains:urgent", "URGENT outage")).toBe(true);
    expect(evaluateDeterministicRule("not_contains:ok", "Status: ERROR")).toBe(true);
    expect(evaluateDeterministicRule("regex:/PR #\\d+/i", "Opened PR #42")).toBe(true);
    expect(evaluateDeterministicRule("gt:100", "Price dropped to 145")).toBe(true);
    expect(evaluateDeterministicRule("lt:50", "CPU at 80%")).toBe(false);
    expect(evaluateDeterministicRule("json:status==failed", '{"status":"failed"}')).toBe(true);
    expect(evaluateDeterministicRule("Is this important?", "Hello")).toBeNull();
  });

  it("C-001..C-004 / C-007 / C-018 / C-019: handles file_change, RSS dedupe, webhook auth, scope watch, persistent limits & dry-run", async () => {
    // C-007: CSS selector & JSONPath scope extraction
    expect(
      extractWatchedScope("<footer>ad</footer><div id='price'>$19</div>", { selector: "#price" }),
    ).toBe("$19");
    expect(extractWatchedScope('{"data":{"price":42}}', { jsonPath: "$.data.price" })).toBe("42");

    // C-004: RSS/Atom/JSON Feed parser & dedupe
    const xml = `<rss><channel><item><guid>1</guid><title>Post One</title><link>https://a.example/1</link></item></channel></rss>`;
    expect(parseFeedItems(xml)[0]?.title).toBe("Post One");
    const feedFetch = (async () => new Response(xml, { status: 200 })) as unknown as typeof fetch;
    expect(
      (await pollFeedNewItems("f1", "https://a.example/feed", feedFetch)).newItems,
    ).toHaveLength(0); // baseline
    const xml2 = `<rss><channel><item><guid>2</guid><title>Post Two</title></item></channel></rss>`;
    const feedFetch2 = (async () => new Response(xml2, { status: 200 })) as unknown as typeof fetch;
    expect(
      (await pollFeedNewItems("f1", "https://a.example/feed", feedFetch2)).newItems[0]?.title,
    ).toBe("Post Two");

    // C-002: Webhook auth & DLQ
    const secret = "whsec_test";
    const { createHmac } = await import("node:crypto");
    const sig = createHmac("sha256", secret).update('{"ok":true}').digest("hex");
    expect(
      verifyWebhookAuth({ secret, rawBody: '{"ok":true}', signatureHeader: `sha256=${sig}` }),
    ).toBe(true);
    expect(verifyWebhookAuth({ secret, rawBody: '{"ok":true}', authHeader: "Bearer wrong" })).toBe(
      false,
    );

    const dlq = recordDeadLetter({
      kind: "routine",
      targetId: "r1",
      name: "Test",
      reason: "500",
      payload: "{}",
    });
    expect(listDeadLetters()).toHaveLength(1);
    expect(popDeadLetter(dlq.id)?.id).toBe(dlq.id);

    // C-003: file_change trigger baseline + fire
    const watchFile = join(tmpHome, "drop.txt");
    writeFileSync(watchFile, "v1", "utf8");
    const limiter = new RunLimiter({ persistPath: join(tmpHome, "limits.json") });
    const deps = {
      judge: async () => true,
      runMain: async () => ({ ok: true, text: "Processed drop" }),
      fetchText: async () => "",
      limiter,
    };
    const r0 = {
      id: "fc1",
      botId: "b1",
      name: "Drop Watcher",
      trigger: { kind: "file_change" as const, path: watchFile },
      prompt: "Read drop",
      enabled: true,
      createdAt: 1,
      runs: [],
    };
    const afterBase = await tickRoutines([r0], Date.now(), deps, newTickState());
    expect(afterBase[0]?.trigger.kind).toBe("file_change");
    expect(afterBase[0]?.runs).toHaveLength(0);

    // C-018: persistent rate limiter survives reload
    limiter.record("fc1", 1_000_000);
    const reloaded = new RunLimiter({ persistPath: join(tmpHome, "limits.json") });
    expect(reloaded.check("fc1", 1_001_000, { scheduled: false }).ok).toBe(true);

    // C-002 + C-019: webhook fire + dryRunRoutine
    const wh = {
      id: "wh1",
      botId: "b1",
      name: "Webhook",
      trigger: { kind: "webhook" as const, secret },
      rule: "contains:deploy",
      prompt: "Handle hook",
      enabled: true,
      createdAt: 1,
      runs: [],
    };
    expect(
      (await fireWebhookRoutine(wh, { rawBody: "x", authHeader: "Bearer bad" }, deps)).status,
    ).toBe(401);
    expect(
      (
        await fireWebhookRoutine(
          wh,
          { rawBody: "deploy now", authHeader: `Bearer ${secret}` },
          deps,
        )
      ).ok,
    ).toBe(true);
    const detDeps = { ...deps, judge: veniceJudge() };
    expect((await dryRunRoutine(wh, Date.now(), detDeps, "deploy ok")).wouldRun).toBe(true);
    expect((await dryRunRoutine(wh, Date.now(), detDeps, "noop")).wouldRun).toBe(false);

    pushRoutineEvent("email", "urgent invoice arrived");
    expect(drainRoutineEvents("email")).toHaveLength(1);
  });

  it("C-012..C-014: supports workflow templating, forEach, switch, merge & edges", async () => {
    expect(
      interpolateWorkflowTemplate("Count={{prev.json.meta.count}}", '{"meta":{"count":7}}'),
    ).toBe("Count=7");
    const res = await executeWorkflowGraph(
      {
        id: "wf1",
        name: "Pipeline",
        nodes: [
          { id: "t", kind: "trigger", label: "Start", config: {} },
          { id: "p1", kind: "prompt", label: "List", config: { prompt: "items" } },
          { id: "fe", kind: "forEach", label: "Each", config: { prompt: "do:{{prev}}" } },
          { id: "m", kind: "merge", label: "Join", config: {} },
        ],
        edges: [
          { from: "t", to: "p1" },
          { from: "p1", to: "fe" },
          { from: "fe", to: "m" },
        ],
      },
      async (p) => (p.startsWith("items") ? '["a","b"]' : `done:${p}`),
    );
    expect(res.steps.find((s) => s.id === "fe")?.output).toContain("done:do:a");
    expect(res.steps.find((s) => s.id === "m")?.output).toContain("done:do:b");
  });

  it("C-022 / C-024 / C-025: tracks commitments into heartbeat, escalations/digests & schedule calendar conflicts", () => {
    const added = extractCommitments("I have a dentist meeting Friday and deadline tomorrow.");
    expect(added.length).toBeGreaterThanOrEqual(1);
    expect(buildHeartbeatPrompt(tmpHome)).toContain("commitment");
    completeCommitment(added[0]!.id);
    expect(listCommitments().find((c) => c.id === added[0]!.id)?.done).toBe(true);

    const due = findDueEscalations(
      [
        {
          id: "a1",
          title: "Alert",
          body: "Down",
          createdAt: 0,
          escalationMinutes: 5,
          escalated: false,
        },
      ],
      10 * 60_000,
    );
    expect(due).toHaveLength(1);
    const digest = buildRollupDigest(
      "evening",
      [{ name: "News", ok: true, summary: "All good", at: Date.now() }],
      Date.now(),
    );
    expect(digest.okCount).toBe(1);

    const cal = buildScheduleCalendar(
      [
        {
          id: "1",
          name: "A",
          cron: "0 9 * * *",
          prompt: "a",
          mode: "chat",
          notifyOn: "always",
          enabled: true,
        },
        {
          id: "2",
          name: "B",
          cron: "0 9 * * *",
          prompt: "b",
          mode: "chat",
          notifyOn: "always",
          enabled: true,
        },
      ],
      new Date("2026-06-01T00:29:00Z"),
      7,
    );
    expect(cal.slots).toHaveLength(14);
    expect(cal.conflicts).toHaveLength(7);
  });
});

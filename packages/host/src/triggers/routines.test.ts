import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GithubItem, GithubOutcome, PollResult } from "../github-connector.js";
import { readBotThread } from "../bot-threads.js";
import { publishTurnNotice } from "../turn-notice.js";
import { dispatchPushAlert } from "../push-subs.js";
import {
  GITHUB_POLL_MS,
  addRunRecord,
  buildBriefingSpeechScript,
  buildNewsSpeechScript,
  checkRoutineInput,
  deliverNewsSpeechScript,
  extractTaggedSpeechBlock,
  isBriefingSpeechBotName,
  isNewsBotName,
  latestFreshBriefingSpeech,
  listRoutines,
  newTickState,
  saveRoutine,
  tickRoutines,
  type Routine,
  type RoutineInput,
  type TickDeps,
} from "./routines.js";
import { RunLimiter } from "./limits.js";

vi.mock("../turn-notice.js", () => ({
  publishTurnNotice: vi.fn(),
}));
vi.mock("../push-subs.js", () => ({
  dispatchPushAlert: vi.fn(async () => ({ sent: 0, failed: 0, results: [] })),
}));

afterEach(() => {
  vi.clearAllMocks();
});

const MINUTE = 60_000;

function routine(over: Partial<Routine> = {}): Routine {
  return {
    id: "r1",
    botId: "b1",
    name: "Check",
    trigger: { kind: "watch", url: "https://example.com/" },
    prompt: "Summarize the change",
    enabled: true,
    createdAt: 0,
    runs: [],
    ...over,
  };
}

function deps(over: Partial<TickDeps> = {}): TickDeps {
  return {
    judge: async () => true,
    runMain: vi.fn(async () => ({ ok: true, text: "did it" })),
    fetchText: vi.fn(async () => "page"),
    limiter: new RunLimiter(),
    ...over,
  };
}

function lastRun(list: Routine[]) {
  const runs = list[0]?.runs ?? [];
  return runs[runs.length - 1];
}

const validInput = (over: Partial<RoutineInput> = {}): RoutineInput => ({
  botId: "bot-a",
  name: "Morning check",
  prompt: "Summarize",
  trigger: { kind: "schedule", cron: "0 7 * * *" },
  ...over,
});

function withHome<T>(fn: () => T): T {
  const dir = mkdtempSync(join(tmpdir(), "iris-routines-"));
  const before = process.env.IRIS_HOME;
  process.env.IRIS_HOME = dir;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = before;
  }
}

describe("routine input", () => {
  it("accepts a valid routine and names the problem with an invalid one", () => {
    expect(checkRoutineInput(validInput())).toBeNull();
    expect(
      checkRoutineInput(validInput({ trigger: { kind: "schedule", cron: "0 7 * *" } })),
    ).toMatch(/cron/);
    expect(
      checkRoutineInput(validInput({ trigger: { kind: "watch", url: "http://192.168.0.1/" } })),
    ).toMatch(/private/);
    expect(
      checkRoutineInput(
        validInput({
          trigger: { kind: "github", filter: "release" } as unknown as RoutineInput["trigger"],
        }),
      ),
    ).toMatch(/filter/);
    expect(checkRoutineInput(validInput({ name: "   " }))).toMatch(/name/);
  });
});

describe("routine store", () => {
  it("allows 50 routines for one bot, refuses the 51st, and leaves other bots alone", () => {
    withHome(() => {
      for (let i = 0; i < 50; i += 1) saveRoutine(validInput({ name: `Routine ${i}` }));
      expect(() => saveRoutine(validInput({ name: "Too many" }))).toThrow(/50/);
      expect(() => saveRoutine(validInput({ botId: "bot-b" }))).not.toThrow();
      expect(listRoutines()).toHaveLength(51);
    });
  });

  it("keeps the id and creation time when a routine is edited", () => {
    withHome(() => {
      const made = saveRoutine(validInput(), 1000);
      const edited = saveRoutine({ ...validInput({ name: "Renamed" }), id: made.id }, 9000);
      expect(edited.id).toBe(made.id);
      expect(edited.createdAt).toBe(1000);
      expect(listRoutines()).toHaveLength(1);
    });
  });
});

describe("addRunRecord", () => {
  it("keeps only the last 20 run records of a routine", () => {
    let r = routine();
    for (let i = 0; i < 25; i += 1) {
      r = addRunRecord(r, { at: i, trigger: "manual", outcome: "ran", detail: String(i) });
    }
    expect(r.runs).toHaveLength(20);
    expect(r.runs[0]?.at).toBe(5);
  });
});

describe("tickRoutines: watched pages", () => {
  it("baselines a page, checks it at most every 15 minutes, and fires once when it changes", async () => {
    let page = "v1";
    const fetchText = vi.fn(async () => page);
    const main = vi.fn(async () => ({ ok: true, text: "summary" }));
    const d = deps({ fetchText, runMain: main });
    const state = newTickState();

    let list = await tickRoutines([routine()], 0, d, state);
    expect(main).not.toHaveBeenCalled();

    list = await tickRoutines(list, 5 * MINUTE, d, state);
    expect(fetchText).toHaveBeenCalledTimes(1);

    page = "v2";
    list = await tickRoutines(list, 15 * MINUTE, d, state);
    expect(main).toHaveBeenCalledTimes(1);
    expect(lastRun(list)).toMatchObject({ trigger: "watch", outcome: "ran" });
  });
});

describe("tickRoutines: judgment", () => {
  it("makes no main call when the judgment says no, and records why", async () => {
    const main = vi.fn(async () => ({ ok: true, text: "x" }));
    const d = deps({ judge: async () => false, runMain: main });
    const r = routine({ trigger: { kind: "schedule", cron: "* * * * *" }, rule: "only if urgent" });
    const list = await tickRoutines([r], 0, d, newTickState());
    expect(main).not.toHaveBeenCalled();
    expect(lastRun(list)).toMatchObject({ trigger: "schedule", outcome: "judged_no" });
  });
});

describe("tickRoutines: GitHub events", () => {
  it("treats the first poll as a baseline, then fires once for new items and polls no more often than every 5 minutes", async () => {
    let items: GithubItem[] = [];
    const pollGithub = vi.fn(async (): Promise<GithubOutcome<PollResult>> => ({
      status: "done",
      value: { items, checks: [] },
    }));
    const main = vi.fn(async () => ({ ok: true, text: "ok" }));
    const d = deps({ pollGithub, runMain: main });
    const state = newTickState();
    const r = routine({ id: "g1", trigger: { kind: "github", filter: "pr" } });

    let list = await tickRoutines([r], 0, d, state);
    expect(main).not.toHaveBeenCalled();

    items = [
      {
        kind: "pr",
        repo: "o/r",
        number: 12,
        title: "Add routines",
        url: "https://github.com/o/r/pull/12",
        updatedAt: "2026-12-05T12:00:00Z",
      },
    ];
    list = await tickRoutines(list, MINUTE, d, state);
    expect(pollGithub).toHaveBeenCalledTimes(1);

    list = await tickRoutines(list, GITHUB_POLL_MS, d, state);
    expect(pollGithub).toHaveBeenCalledTimes(2);
    expect(main).toHaveBeenCalledTimes(1);
    expect(lastRun(list)).toMatchObject({ trigger: "github", outcome: "ran" });
  });
});

describe("tickRoutines: limits", () => {
  it("runs a scheduled routine at most once in five minutes, and records the skipped minute as limited", async () => {
    const main = vi.fn(async () => ({ ok: true, text: "ok" }));
    const d = deps({ runMain: main });
    const state = newTickState();
    const r = routine({ trigger: { kind: "schedule", cron: "* * * * *" } });

    let list = await tickRoutines([r], 0, d, state);
    list = await tickRoutines(list, MINUTE, d, state);
    expect(main).toHaveBeenCalledTimes(1);
    expect(lastRun(list)).toMatchObject({ trigger: "schedule", outcome: "limited" });

    list = await tickRoutines(list, 5 * MINUTE, d, state);
    expect(main).toHaveBeenCalledTimes(2);
  });
});

describe("News Bot speech script and delivery", () => {
  const SAMPLE_BRIEFING = [
    "Happy New Year, Edward — welcome to **2027-01-01**!",
    "",
    "---",
    "",
    "### 1. Urgent Security & Breaking Fixes",
    "",
    "* **`point-and-shoot` — `libjxl` `CVE-2026-158231` (CVSS 7.5 High, P1, `INSP-068` Monthly):**",
    "  Affects **`libjxl 0.7.0–0.12.0`**; fixed in **`v0.13.0`** ([NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-158231)). See [THIRD_PARTY.md](file:///C:/Users/edwar/point-and-shoot/native/THIRD_PARTY.md).",
    "* **`point-and-shoot` — `ExifTool` `CVE-2026-151084` (CVSS 9.8 Critical RCE, P1, `INSP-074` Monthly):**",
    "  Arbitrary Perl `eval` execution in `Image::ExifTool 13.20–13.67`; fixed in **`13.68`** ([NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-151084)).",
    "* **`Iris` — Telemetry notice:** minor informational update.",
    "",
    "### 2. General News",
    "* Some low-priority story with https://example.com/news.",
  ].join("\n");

  it("identifies News Bot and Personal Assistant names case-insensitively", () => {
    expect(isNewsBotName("News Bot")).toBe(true);
    expect(isNewsBotName("newsbot")).toBe(true);
    expect(isNewsBotName("News Bot Daily Briefing")).toBe(true);
    expect(isNewsBotName("Personal Assistant")).toBe(false);
    expect(isBriefingSpeechBotName("News Bot")).toBe(true);
    expect(isBriefingSpeechBotName("Personal Assistant")).toBe(true);
    expect(isBriefingSpeechBotName("personal assistant morning")).toBe(true);
    expect(isBriefingSpeechBotName("Argus Report")).toBe(false);
  });

  it("builds a plain-text speech script under 75 words without version numbers, CVEs, or URLs", () => {
    const script = buildNewsSpeechScript(SAMPLE_BRIEFING);
    const words = script.split(/\s+/).filter(Boolean);
    expect(script.startsWith("Good morning Edward")).toBe(true);
    expect(words.length).toBeLessThanOrEqual(75);
    expect(script).not.toMatch(/https?:\/\/|file:\/\/|www\./i);
    expect(script).not.toMatch(/[*_`#[\]|]/);
    expect(script).not.toMatch(/CVE-\d+|CVSS|INSP-\d+|v?\d+\.\d+\.\d+/i);
    expect(script).toContain("libjxl");
    expect(script).toContain("ExifTool");
    expect(script).not.toContain("General News");
  });

  it("prefers a tagged <<<SPEECH>>> block, strips tags and version noise, and summarizes Personal Assistant briefings", () => {
    const tagged = extractTaggedSpeechBlock(
      "Full briefing.\n<<<SPEECH>>>Good morning Edward. libjxl 0.13.0 and ExifTool 13.68 need updates (CVE-2026-158231).<<<END_SPEECH>>>",
    );
    expect(tagged.cleanText).toBe("Full briefing.");
    const fromTagged = buildBriefingSpeechScript(
      "Full briefing.\n<<<SPEECH>>>Good morning Edward. libjxl 0.13.0 and ExifTool 13.68 need updates (CVE-2026-158231).<<<END_SPEECH>>>",
    );
    expect(fromTagged.startsWith("Good morning Edward")).toBe(true);
    expect(fromTagged).not.toMatch(/0\.13\.0|13\.68|CVE-/);
    expect(fromTagged).toContain("libjxl");
    expect(fromTagged).toContain("ExifTool");

    const paSample = [
      "## Morning Briefing: Friday, Jan 1, 2027",
      "**Calendar (Thunderbird, today, AST)**",
      "- **8:30 AM – 2:30 PM:** Puerto Rico Coffee Plantation & Waterfall River Tour",
      "- **9:00 AM – 4:00 PM:** Arecibo tour for 5 guests",
      "**Mail that needs attention**",
      "1. **`point-and-shoot` PR #78** (EV offset dial, NEW-01): Cursor Bugbot has *not approved* it.",
      "2. **Bókun booking:** New booking for **Sun Jan 3 at 8:30 AM** (ref `I-H-T158978336`, external ref `GYGVN2WAVAMV`).",
    ].join("\n");
    const paScript = buildBriefingSpeechScript(paSample);
    expect(paScript.startsWith("Good morning Edward")).toBe(true);
    expect(paScript.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(75);
    expect(paScript).not.toMatch(/I-H-T158978336|GYGVN2WAVAMV|NEW-01|PR #78/);
    expect(paScript).toContain("point-and-shoot");
    expect(paScript).toContain("Coffee Plantation");
  });

  it("handles single-item, empty, and very long briefings within the word limit", () => {
    const empty = buildNewsSpeechScript("   ");
    expect(empty).toBe("Good morning Edward. No urgent items in today's briefing.");

    const single = buildNewsSpeechScript(
      "### Urgent\n- **API outage:** production checkout returned 503 for 4 minutes. https://status.example.com",
    );
    expect(single.startsWith("Good morning Edward")).toBe(true);
    expect(single).toContain("API outage");
    expect(single).not.toContain("https://");

    const huge = `### Urgent\n- ${"alert ".repeat(120)}\n- ${"issue ".repeat(120)}`;
    const capped = buildNewsSpeechScript(huge);
    expect(capped.startsWith("Good morning Edward")).toBe(true);
    expect(capped.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(75);
  });

  it("stores a speech-tagged message, sends notifications with the script, and deduplicates repeats", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-news-speech-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const script = "Good morning Edward. Top item: Kotlin CVE-2026-53914.";
      const first = deliverNewsSpeechScript({
        botId: "news-test",
        title: "Iris · News Bot",
        speechScript: script,
        model: "test/model",
        now: 1_000_000,
      });
      const dup = deliverNewsSpeechScript({
        botId: "news-test",
        title: "Iris · News Bot",
        speechScript: script,
        now: 1_030_000,
      });
      expect(first).toBe(true);
      expect(dup).toBe(false);
      const entries = readBotThread("news-test", 10) as Array<Record<string, unknown>>;
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        role: "schedule",
        kind: "speech",
        speech: true,
        text: script,
        ok: true,
        model: "test/model",
      });
      expect(publishTurnNotice).toHaveBeenCalledTimes(1);
      expect(publishTurnNotice).toHaveBeenCalledWith("Iris · News Bot", script, {
        desktop: false,
      });
      expect(dispatchPushAlert).toHaveBeenCalledTimes(1);
      expect(dispatchPushAlert).toHaveBeenCalledWith("Iris · News Bot", script);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("extracts only fresh speech-tagged entries for briefing_speech WebSocket broadcasts", () => {
    const now = 2_000_000;
    const entries = [
      {
        role: "schedule",
        kind: "speech",
        speech: true,
        text: "Good morning Edward. Old.",
        at: now - 600_000,
      },
      { role: "schedule", text: "Markdown report", at: now - 10_000 },
      {
        role: "schedule",
        kind: "speech",
        speech: true,
        text: "Good morning Edward. Fresh.",
        at: now - 5_000,
      },
    ];
    expect(latestFreshBriefingSpeech("76ccfee1", "News Bot", entries, { now })).toEqual({
      type: "briefing_speech",
      key: `76ccfee1:${now - 5_000}:Good morning Edward. Fresh.`,
      botId: "76ccfee1",
      name: "News Bot",
      text: "Good morning Edward. Fresh.",
      at: now - 5_000,
    });
    expect(latestFreshBriefingSpeech("76ccfee1", "News Bot", [entries[0]!], { now })).toBeNull();
    expect(latestFreshBriefingSpeech("96f88bf7", "IHPRT Bot", entries, { now })).toBeNull();
  });

  it("generates speechScript on News Bot routines and skips non-News routines", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-news-routine-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const d = deps({
        runMain: vi.fn(async () => ({ ok: true, text: SAMPLE_BRIEFING })),
      });
      const newsRoutine = routine({
        id: "r-news",
        botId: "bot-news",
        name: "News Bot Daily Briefing",
        trigger: { kind: "schedule", cron: "* * * * *" },
      });
      const list = await tickRoutines([newsRoutine], 1_000_000, d, newTickState());
      const run = lastRun(list);
      expect(run?.outcome).toBe("ran");
      expect(run?.speechScript?.startsWith("Good morning Edward")).toBe(true);
      expect(run?.speechScript?.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(60);
      expect(publishTurnNotice).toHaveBeenCalledWith(
        "Iris · News Bot Daily Briefing",
        run?.speechScript,
        { desktop: false },
      );
      expect(dispatchPushAlert).toHaveBeenCalledWith(
        "Iris · News Bot Daily Briefing",
        run?.speechScript,
      );

      vi.clearAllMocks();
      const otherRoutine = routine({
        id: "r-other",
        botId: "bot-other",
        name: "Argus Check",
        trigger: { kind: "schedule", cron: "* * * * *" },
      });
      const otherList = await tickRoutines([otherRoutine], 1_000_000, d, newTickState());
      expect(lastRun(otherList)?.speechScript).toBeUndefined();
      expect(publishTurnNotice).not.toHaveBeenCalled();
      expect(dispatchPushAlert).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

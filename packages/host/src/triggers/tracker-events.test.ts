import { describe, expect, it, vi } from "vitest";
import type { ConnectorSettings } from "../connectors/config.js";
import { pollExternalRoutineSources } from "../connectors/smtp-and-pollers.js";
import { createDeltaPoller, type TrackerPoll } from "../connectors/tracker-poll.js";
import { RunLimiter } from "./limits.js";
import {
  checkRoutineInput,
  newTickState,
  tickRoutines,
  type Routine,
  type TickDeps,
} from "./routines.js";
import { buildTrackerPoller, createTrackerPoller, TRACKER_POLL_MS } from "./tracker-events.js";
import { drainRoutineEvents, pushRoutineEvent } from "./webhook-server.js";

describe("createTrackerPoller: rate limit and credentials", () => {
  function harness(build: ReturnType<typeof vi.fn>) {
    let now = 0;
    const pushed: Array<{ detail: string; source: string }> = [];
    const poll = createTrackerPoller({
      settings: () => ({}) as ConnectorSettings,
      now: () => now,
      build: build as never,
      push: (detail, source) => pushed.push({ detail, source }),
    });
    return { poll, pushed, at: (t: number) => (now = t) };
  }

  it("polls a source at most once a minute, and tags what it queues with the source", async () => {
    const calls = { n: 0 };
    const tracker: TrackerPoll = async () => (calls.n++ === 0 ? [] : ["Jira ABC-9 new"]);
    const h = harness(vi.fn(() => ({ signature: "s1", poll: tracker })));
    await h.poll(["jira"]);
    h.at(TRACKER_POLL_MS - 1);
    await h.poll(["jira"]);
    expect(calls.n).toBe(1);
    h.at(TRACKER_POLL_MS);
    await h.poll(["jira"]);
    expect(h.pushed).toEqual([{ detail: "Jira ABC-9 new", source: "jira" }]);
  });

  it("skips a source whose credentials are missing", async () => {
    const tracker = vi.fn(async () => ["should not run"]);
    const h = harness(vi.fn(() => null));
    await h.poll(["linear"]);
    expect(tracker).not.toHaveBeenCalled();
    expect(h.pushed).toEqual([]);
  });

  it("starts a fresh baseline when the credentials change, so old items are not replayed", async () => {
    let now = 0;
    let items = ["old"];
    const pushed: string[] = [];
    let signature = "a";
    // A real poller reports only what is new, so the fake is a delta poller over the same list.
    const poll = createTrackerPoller({
      settings: () => ({}) as ConnectorSettings,
      now: () => now,
      build: () => ({
        signature,
        poll: createDeltaPoller(
          async () => items,
          (s) => s,
          (s) => s,
        ),
      }),
      push: (detail) => pushed.push(detail),
    });
    await poll(["jira"]);
    items = ["old", "new one"];
    now = TRACKER_POLL_MS;
    await poll(["jira"]);
    expect(pushed).toEqual(["new one"]);
    signature = "b";
    now = 2 * TRACKER_POLL_MS;
    await poll(["jira"]);
    expect(pushed).toEqual(["new one"]);
  });

  it("survives a failed poll and tries again after the interval", async () => {
    let now = 0;
    let fail = true;
    const pushed: string[] = [];
    const poll = createTrackerPoller({
      settings: () => ({}) as ConnectorSettings,
      now: () => now,
      build: () => ({
        signature: "s",
        poll: async () => {
          if (fail) throw new Error("HTTP 500");
          return ["back"];
        },
      }),
      push: (detail) => pushed.push(detail),
    });
    await expect(poll(["linear"])).resolves.toBeUndefined();
    fail = false;
    now = TRACKER_POLL_MS;
    await poll(["linear"]);
    expect(pushed).toEqual(["back"]);
  });
});

describe("buildTrackerPoller: which credentials enable a source", () => {
  it("needs an https Jira site, an email and a token", () => {
    const base = { baseUrl: "https://x.atlassian.net", email: "e@x.test", apiToken: "t" };
    expect(buildTrackerPoller("jira", { jira: base })).not.toBeNull();
    expect(buildTrackerPoller("jira", { jira: { ...base, baseUrl: "http://x.test" } })).toBeNull();
    expect(buildTrackerPoller("jira", { jira: { ...base, email: "" } })).toBeNull();
    expect(buildTrackerPoller("jira", {})).toBeNull();
  });

  it("reads the Linear key from connectors.json, and has no Slack poller yet", () => {
    expect(buildTrackerPoller("linear", { linear: { apiKey: "lin_api_test" } })).not.toBeNull();
    expect(buildTrackerPoller("linear", { linear: {} })).toBeNull();
    expect(buildTrackerPoller("slack", { slack: { token: "x" } })).toBeNull();
  });
});

describe("Slack and Linear pushes use the tracker queue", () => {
  it("tags each item with its source", async () => {
    drainRoutineEvents();
    await pollExternalRoutineSources({
      email: async () => ["mail"],
      slack: async () => ["slack ping"],
      linear: async () => ["LIN-1 moved"],
    });
    const events = drainRoutineEvents();
    expect(events.map((e) => [e.kind, e.tag ?? null, e.detail])).toEqual([
      ["email", null, "mail"],
      ["tracker", "slack", "slack ping"],
      ["tracker", "linear", "LIN-1 moved"],
    ]);
  });
});

describe("tracker routines", () => {
  const trackerRoutine = (source: "jira" | "linear", contains?: string): Routine => ({
    id: `r-${source}-${contains ?? "any"}`,
    botId: "b1",
    name: "Watch",
    trigger: { kind: "tracker", source, contains },
    prompt: "Look at the new item",
    enabled: true,
    createdAt: 0,
    runs: [],
  });

  function deps(runMain: TickDeps["runMain"]): TickDeps {
    return {
      judge: async () => true,
      runMain,
      fetchText: async () => "",
      limiter: new RunLimiter(),
    };
  }

  it("validates the source and the text filter", () => {
    const base = { botId: "b1", name: "n", prompt: "p" };
    expect(checkRoutineInput({ ...base, trigger: { kind: "tracker", source: "jira" } })).toBeNull();
    expect(
      checkRoutineInput({ ...base, trigger: { kind: "tracker", source: "github" as never } }),
    ).toMatch(/jira, linear or slack/);
    expect(
      checkRoutineInput({
        ...base,
        trigger: { kind: "tracker", source: "jira", contains: "x".repeat(121) },
      }),
    ).toMatch(/120 characters/);
  });

  it("takes only its own source, and only items whose text matches the filter", async () => {
    drainRoutineEvents();
    const runMain = vi.fn<(r: Routine, c: string) => Promise<{ ok: boolean; text: string }>>(
      async () => ({ ok: true, text: "done" }),
    );
    pushRoutineEvent("tracker", "Jira ABC-1 database outage (To Do)", { tag: "jira" });
    pushRoutineEvent("tracker", "Linear ENG-2 database outage", { tag: "linear" });
    pushRoutineEvent("tracker", "Jira ABC-3 copy fix (To Do)", { tag: "jira" });
    const list = await tickRoutines(
      [trackerRoutine("jira", "OUTAGE"), trackerRoutine("linear")],
      1000,
      deps(runMain),
      newTickState(),
    );
    // The Jira routine's filter matches the first item only; the Linear routine takes the Linear item.
    expect(runMain).toHaveBeenCalledTimes(2);
    const contexts = runMain.mock.calls.map((c) => c[1]);
    expect(contexts.some((c) => c.includes("ABC-1") && !c.includes("ABC-3"))).toBe(true);
    expect(contexts.some((c) => c.includes("ENG-2"))).toBe(true);
    expect(list.every((r) => r.runs.length === 1)).toBe(true);
  });
});

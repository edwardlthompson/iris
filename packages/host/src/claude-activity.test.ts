import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ACTIVE_WINDOW_MS,
  applyHookEvent,
  finishedTurns,
  markerName,
  pruneMarkers,
  readClaudeSessions,
  type ClaudeSession,
} from "./claude-activity.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-activity-"));
});

function event(name: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hook_event_name: name,
    session_id: "abc-123",
    cwd: "C:\\Users\\edwar\\Iris",
    transcript_path: join(dir, "none.jsonl"),
    ...extra,
  };
}

describe("applyHookEvent", () => {
  it("marks a session busy when a prompt is submitted, and idle with its reply when it stops", () => {
    expect(applyHookEvent(event("UserPromptSubmit"), null, 1000, dir)).toBe("written");
    expect(readClaudeSessions(1500, dir)).toEqual([
      { session: "abc-123", folder: "Iris", since: 1000, running: true, lastMessage: null },
    ]);
    applyHookEvent(event("Stop", { last_assistant_message: "All done." }), null, 2000, dir);
    expect(readClaudeSessions(2100, dir)).toEqual([
      { session: "abc-123", folder: "Iris", since: 1000, running: false, lastMessage: "All done." },
    ]);
  });

  it("keeps a session busy at Stop while background tasks are still running", () => {
    applyHookEvent(event("UserPromptSubmit"), null, 1000, dir);
    applyHookEvent(event("Stop", { background_tasks: [{ id: "t1" }] }), null, 2000, dir);
    expect(readClaudeSessions(2100, dir)[0]?.running).toBe(true);
  });

  it("marks the session ended at SessionEnd, keeping the reply it ended with", () => {
    applyHookEvent(event("UserPromptSubmit"), null, 1000, dir);
    applyHookEvent(event("Stop", { last_assistant_message: "Done." }), null, 1500, dir);
    expect(applyHookEvent(event("SessionEnd"), null, 2000, dir)).toBe("written");
    expect(readClaudeSessions(2000, dir)).toEqual([
      { session: "abc-123", folder: "Iris", since: 1000, running: false, lastMessage: "Done." },
    ]);
  });

  it("writes nothing for runs Iris started itself", () => {
    expect(applyHookEvent(event("UserPromptSubmit"), "iris", 1000, dir)).toBe("ignored");
    expect(readClaudeSessions(1000, dir)).toEqual([]);
  });

  it("stores no prompt text", () => {
    applyHookEvent(event("UserPromptSubmit", { prompt: "a private request" }), null, 1000, dir);
    expect(readFileSync(join(dir, markerName("abc-123")), "utf8")).not.toContain("private request");
  });

  it("ignores events it does not use, and input without a session", () => {
    expect(applyHookEvent(event("PreToolUse"), null, 1000, dir)).toBe("ignored");
    expect(applyHookEvent({ hook_event_name: "UserPromptSubmit" }, null, 1000, dir)).toBe(
      "ignored",
    );
    expect(readClaudeSessions(1000, dir)).toEqual([]);
  });
});

describe("readClaudeSessions", () => {
  it("stops counting a session as running once nothing has moved for the active window", () => {
    applyHookEvent(event("UserPromptSubmit"), null, 1000, dir);
    expect(readClaudeSessions(1000 + ACTIVE_WINDOW_MS, dir)[0]?.running).toBe(true);
    expect(readClaudeSessions(1000 + ACTIVE_WINDOW_MS + 1, dir)[0]?.running).toBe(false);
  });

  it("stays busy while the transcript is still being written, even without hook events", () => {
    const transcript = join(dir, "live.jsonl");
    writeFileSync(transcript, "{}\n");
    applyHookEvent(event("UserPromptSubmit", { transcript_path: transcript }), null, 1000, dir);
    const later = 1000 + ACTIVE_WINDOW_MS * 3;
    utimesSync(transcript, new Date(later - 1000), new Date(later - 1000));
    expect(readClaudeSessions(later, dir)[0]?.running).toBe(true);
  });

  it("does not report an Iris run as a running session even if its marker exists", () => {
    applyHookEvent(event("UserPromptSubmit"), null, 1000, dir);
    writeFileSync(
      join(dir, markerName("abc-123")),
      JSON.stringify({
        session: "abc-123",
        folder: "Iris",
        state: "active",
        since: 1000,
        updatedAt: 1000,
        origin: "iris",
      }),
    );
    expect(readClaudeSessions(1000, dir)[0]?.running).toBe(false);
  });

  it("keeps marker names to safe characters", () => {
    expect(markerName("../etc/abc 123")).toBe("etcabc123.json");
  });
});

describe("pruneMarkers", () => {
  it("removes an ended marker a minute after the session ended", () => {
    applyHookEvent(event("UserPromptSubmit"), null, 1000, dir);
    applyHookEvent(event("SessionEnd"), null, 1000, dir);
    expect(pruneMarkers(1000 + 60_000, dir)).toBe(0);
    expect(pruneMarkers(1000 + 60_001, dir)).toBe(1);
    expect(readClaudeSessions(1000 + 60_001, dir)).toEqual([]);
  });

  it("keeps an idle marker for a day, since an open session may still be waiting", () => {
    applyHookEvent(event("UserPromptSubmit"), null, 1000, dir);
    applyHookEvent(event("Stop"), null, 1000, dir);
    expect(pruneMarkers(1000 + 24 * 60 * 60_000, dir)).toBe(0);
    expect(pruneMarkers(1000 + 24 * 60 * 60_000 + 1, dir)).toBe(1);
  });
});

describe("finishedTurns", () => {
  const seen = (folder: string, running: boolean): ClaudeSession => ({
    session: "s",
    folder,
    since: 1,
    running,
    lastMessage: null,
  });

  it("reports a turn that stopped, with the reply it ended with", () => {
    const before = new Map([["s", seen("Iris", true)]]);
    const now = [{ ...seen("Iris", false), lastMessage: "Done." }];
    expect(finishedTurns(before, now)).toEqual([{ folder: "Iris", text: "Done." }]);
  });

  it("reports a turn whose session has gone, without a reply", () => {
    expect(finishedTurns(new Map([["s", seen("Iris", true)]]), [])).toEqual([
      { folder: "Iris", text: null },
    ]);
  });

  it("reports nothing for sessions that were idle or are still running", () => {
    expect(finishedTurns(new Map([["s", seen("Iris", false)]]), [])).toEqual([]);
    expect(finishedTurns(new Map([["s", seen("Iris", true)]]), [seen("Iris", true)])).toEqual([]);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  killShellSession,
  listShellSessionRows,
  setShellMonitorSink,
  startShellSession,
  watchShellSession,
  type ShellMonitorEvent,
} from "./pool-shells.js";

let events: ShellMonitorEvent[] = [];
let dir = "";

beforeEach(() => {
  events = [];
  setShellMonitorSink((event) => events.push(event));
  dir = process.cwd();
});

afterEach(() => {
  setShellMonitorSink(null);
});

async function waitFor(check: () => boolean, ms = 8_000): Promise<void> {
  const until = Date.now() + ms;
  while (!check() && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

const matches = () => events.filter((e): e is Extract<ShellMonitorEvent, { kind: "match" }> => e.kind === "match");

describe("monitors: a shell session's output becomes notifications (A-029)", () => {
  it("a watch fires once for each new line that holds its text, and not for other lines", async () => {
    const { id } = startShellSession(
      "node -e \"console.log('build ok'); setTimeout(() => console.log('deploy done'), 200)\"",
      dir,
    );
    expect(watchShellSession(id, "done").ok).toBe(true);
    await waitFor(() => matches().length >= 1);
    expect(matches()).toHaveLength(1);
    expect(matches()[0]?.line).toBe("deploy done");
    expect(matches()[0]?.sessionId).toBe(id);
    killShellSession(id);
  });

  it("a line split across two chunks still fires once, when it is complete", async () => {
    const { id } = startShellSession(
      "node -e \"process.stdout.write('dep'); setTimeout(() => process.stdout.write('loy done' + String.fromCharCode(10)), 150)\"",
      dir,
    );
    expect(watchShellSession(id, "deploy done").ok).toBe(true);
    await waitFor(() => matches().length >= 1);
    expect(matches().map((m) => m.line)).toEqual(["deploy done"]);
    killShellSession(id);
  });

  it("the watch text is matched without regard to case", async () => {
    const { id } = startShellSession("node -e \"console.log('ERROR: bad')\"", dir);
    expect(watchShellSession(id, "error").ok).toBe(true);
    await waitFor(() => matches().length >= 1);
    expect(matches()).toHaveLength(1);
    killShellSession(id);
  });

  it("the session's end is sent once, when it has a watch", async () => {
    const { id } = startShellSession("node -e \"console.log('quick')\"", dir);
    expect(watchShellSession(id, "quick").ok).toBe(true);
    await waitFor(() => events.some((e) => e.kind === "exit"));
    const exits = events.filter((e) => e.kind === "exit");
    expect(exits).toHaveLength(1);
    expect(exits[0]).toMatchObject({ kind: "exit", sessionId: id, exitCode: 0 });
    killShellSession(id);
  });

  it("refuses an unknown session, an empty or very long text, and a sixth watch on one session", () => {
    expect(watchShellSession("nope", "x").ok).toBe(false);
    const { id } = startShellSession("node -e \"setTimeout(() => {}, 5000)\"", dir);
    expect(watchShellSession(id, "   ").ok).toBe(false);
    expect(watchShellSession(id, "x".repeat(121)).ok).toBe(false);
    for (let i = 0; i < 5; i++) expect(watchShellSession(id, `w${i}`).ok).toBe(true);
    expect(watchShellSession(id, "w5").ok).toBe(false);
    killShellSession(id);
  });

  it("killing a watched session sends no end notice: the owner or the agent stopped it", async () => {
    const { id } = startShellSession("node -e \"setTimeout(() => {}, 5000)\"", dir);
    expect(watchShellSession(id, "never").ok).toBe(true);
    killShellSession(id);
    await new Promise((r) => setTimeout(r, 800));
    expect(events.filter((e) => e.kind === "exit" && e.sessionId === id)).toHaveLength(0);
  });

  it("a watch on a session that has already exited says so, and does not start", async () => {
    const { id } = startShellSession("node -e \"console.log('done already')\"", dir);
    await waitFor(() => listShellSessionRows().find((r) => r.id === id)?.running === false);
    const result = watchShellSession(id, "done");
    expect(result.ok).toBe(false);
    expect(String(result.reason)).toContain("already exited");
    killShellSession(id);
  });
});

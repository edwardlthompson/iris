import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  killShellSession,
  readShellSession,
  sendShellInput,
  shellSessionIdFromArgs,
  startShellSession,
  watchShellSession,
} from "./pool-shells.js";
import { POOL_TOOLS } from "./pool-tools.js";

describe("shellSessionIdFromArgs", () => {
  it.each([
    [{ sessionId: "abc123" }, "abc123"],
    [{ session_id: "abc123" }, "abc123"],
    [{ sessionID: "abc123" }, "abc123"],
    [{ shell_id: "abc123" }, "abc123"],
    [{ shellId: "abc123" }, "abc123"],
    [{ session: "abc123" }, "abc123"],
    [{ id: " abc123 " }, "abc123"],
    [{ sessionId: "", id: "zz" }, "zz"],
    [{ id: 42 }, "42"],
    [{ sessionId: null }, ""],
    [{ sessionId: "   " }, ""],
    [{}, ""],
  ])("reads %j as %j", (args, want) => {
    expect(shellSessionIdFromArgs(args as Record<string, unknown>)).toBe(want);
  });

  it("prefers sessionId over the other spellings", () => {
    expect(shellSessionIdFromArgs({ id: "second", sessionId: "first" })).toBe("first");
  });
});

describe("a missing or unknown shell session id", () => {
  it("says no id was given and lists the sessions that are running", () => {
    const started = startShellSession("echo listed_here", process.cwd());
    try {
      const msg = readShellSession("");
      expect(msg).toContain("No sessionId given");
      expect(msg).toContain(started.id);
    } finally {
      killShellSession(started.id);
    }
  });

  it("names an unknown id", () => {
    const msg = readShellSession("nope0000");
    expect(msg).toContain("Shell session nope0000 not found");
  });

  it("says so when nothing is running, and how to start one", () => {
    const msg = readShellSession("");
    expect(msg).toContain("No sessionId given");
    expect(msg).toContain("no active shell sessions");
    expect(msg).toContain('"start"');
  });

  it("gives send_input, kill and watch the same answer", () => {
    expect(sendShellInput("nope0000", "x")).toContain("Shell session nope0000 not found");
    expect(killShellSession("nope0000")).toContain("Shell session nope0000 not found");
    const watched = watchShellSession("nope0000", "ready");
    expect(watched.ok).toBe(false);
    expect(watched.reason).toContain("Shell session nope0000 not found");
  });
});

describe("a shell that cannot start", () => {
  it("ends the session with the reason instead of throwing from the event loop", async () => {
    const started = startShellSession("echo never", join(tmpdir(), "iris-no-such-folder-xyz"));
    try {
      const deadline = Date.now() + 5000;
      let text = readShellSession(started.id);
      while (!text.includes("exited") && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 50));
        text = readShellSession(started.id);
      }
      expect(text).toMatch(/exited \(-?\d+\)/);
      expect(text).toContain("could not start");
    } finally {
      killShellSession(started.id);
    }
  });
});

describe("the shell_session tool text", () => {
  const tool = POOL_TOOLS.find((t) => t.function.name === "shell_session");

  it("says that on Windows the command runs in PowerShell, with the form to use", () => {
    const text = String(tool?.function.description ?? "");
    expect(text).toContain("PowerShell");
    expect(text).toContain("Set-Location");
    expect(text).toContain("cd /d");
  });

  it("tells the caller to pass the id that start returned as sessionId", () => {
    const text = String(tool?.function.description ?? "");
    expect(text).toContain("sessionId");
  });
});

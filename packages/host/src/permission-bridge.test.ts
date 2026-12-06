import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  askIrisPermission,
  decisionFromAnswer,
  permissionHookOutput,
  permissionRequestFromHook,
  startPermissionWatch,
  summarizeToolUse,
  writeHostAlive,
} from "./permission-bridge.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-perm-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const hook = {
  hook_event_name: "PermissionRequest",
  session_id: "sess-1",
  cwd: "C:\\Users\\edwar\\Iris",
  tool_name: "Bash",
  tool_input: { command: "pnpm typecheck" },
};

describe("summarizeToolUse", () => {
  it("names the command for shell tools", () => {
    expect(summarizeToolUse("Bash", { command: "pnpm test" })).toBe("Run: pnpm test");
  });

  it("names the file for edit and read tools", () => {
    expect(summarizeToolUse("Edit", { file_path: "a.ts" })).toBe("Edit a.ts");
    expect(summarizeToolUse("Read", { file_path: "b.ts" })).toBe("Read b.ts");
  });

  it("falls back to the tool name and caps long commands", () => {
    expect(summarizeToolUse("Glob", {})).toBe("Use Glob");
    expect(summarizeToolUse("Bash", { command: "x".repeat(500) }).length).toBeLessThanOrEqual(300);
  });
});

describe("permissionRequestFromHook", () => {
  it("builds a request from the hook input", () => {
    const req = permissionRequestFromHook(hook, "req-1", 1000);
    expect(req).toEqual({
      id: "req-1",
      tool: "Bash",
      summary: "Run: pnpm typecheck",
      session: "sess-1",
      folder: "Iris",
      createdAt: 1000,
    });
  });

  it("ignores other hook events and missing tool names", () => {
    expect(permissionRequestFromHook({ ...hook, hook_event_name: "Stop" }, "r", 1)).toBeNull();
    expect(permissionRequestFromHook({ ...hook, tool_name: undefined }, "r", 1)).toBeNull();
  });
});

describe("decisionFromAnswer", () => {
  it("maps the phone's labels to allow, deny, or ask-in-terminal", () => {
    expect(decisionFromAnswer("Allow")).toBe("allow");
    expect(decisionFromAnswer("Deny")).toBe("deny");
    expect(decisionFromAnswer("timeout")).toBe("ask");
  });

  it("denies refusals and anything unknown, so unknown text never grants access", () => {
    expect(decisionFromAnswer("Allow once")).toBe("allow");
    expect(decisionFromAnswer("accept")).toBe("allow");
    expect(decisionFromAnswer("yes")).toBe("allow");
    expect(decisionFromAnswer("Don't allow")).toBe("deny");
    expect(decisionFromAnswer("Not allowed")).toBe("deny");
    expect(decisionFromAnswer("")).toBe("deny");
  });
});

describe("permissionHookOutput", () => {
  it("returns Claude Code's allow and deny shapes, and nothing for ask", () => {
    expect(JSON.parse(permissionHookOutput("allow") ?? "null")).toEqual({
      hookSpecificOutput: {
        hookEventName: "PermissionRequest",
        decision: { behavior: "allow" },
      },
    });
    const denied = JSON.parse(permissionHookOutput("deny") ?? "null") as {
      hookSpecificOutput: { decision: { behavior: string } };
    };
    expect(denied.hookSpecificOutput.decision.behavior).toBe("deny");
    expect(permissionHookOutput("ask")).toBeNull();
  });
});

describe("askIrisPermission (hook side)", () => {
  it("asks the terminal when the Iris host is not running", async () => {
    const decision = await askIrisPermission(hook, { dir, now: () => 5000, waitMs: 200 });
    expect(decision).toBe("ask");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("writes a request and returns the phone's decision", async () => {
    writeHostAlive(dir, 5000);
    const watch = startPermissionWatch({
      dir,
      now: () => 5000,
      phoneCount: () => 1,
      show: async (req) => {
        expect(req.summary).toBe("Run: pnpm typecheck");
        return "Allow";
      },
      waitMs: 1000,
      intervalMs: 10,
    });
    const decision = await askIrisPermission(hook, {
      dir,
      now: () => 5000,
      waitMs: 1000,
      pollMs: 10,
    });
    watch.stop();
    expect(decision).toBe("allow");
    expect(readdirSync(dir).filter((f) => f.endsWith(".json"))).toEqual([]);
  });
});

describe("startPermissionWatch keeps the host up when the heartbeat cannot be written", () => {
  it("ticks on with no unhandled rejection while host.alive.json is blocked", async () => {
    // A directory at host.alive.json fails every heartbeat write, as a Windows reader holding the file does.
    mkdirSync(join(dir, "host.alive.json"));
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    const watch = startPermissionWatch({
      dir,
      phoneCount: () => 1,
      show: async () => "Deny",
      waitMs: 1000,
      intervalMs: 5,
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    watch.stop();
    process.off("unhandledRejection", onUnhandled);
    expect(unhandled).toEqual([]);
  });
});

describe("startPermissionWatch (host side)", () => {
  it("shows one request at a time and writes the phone's Deny back", async () => {
    writeHostAlive(dir, 5000);
    const shown: string[] = [];
    const watch = startPermissionWatch({
      dir,
      now: () => 5000,
      phoneCount: () => 1,
      show: async (req) => {
        shown.push(req.id);
        return "Deny";
      },
      waitMs: 1000,
      intervalMs: 10,
    });
    writeFileSync(
      join(dir, "r1.request.json"),
      JSON.stringify({
        id: "r1",
        tool: "Bash",
        summary: "a",
        session: null,
        folder: "",
        createdAt: 1,
      }),
    );
    writeFileSync(
      join(dir, "r2.request.json"),
      JSON.stringify({
        id: "r2",
        tool: "Bash",
        summary: "b",
        session: null,
        folder: "",
        createdAt: 2,
      }),
    );
    await waitFor(() => readdirSync(dir).includes("r2.decision.json"));
    watch.stop();
    expect(shown).toEqual(["r1", "r2"]);
    expect(JSON.parse(readFileSync(join(dir, "r1.decision.json"), "utf8"))).toEqual({
      decision: "deny",
    });
  });

  it("answers ask-in-terminal at once when no phone is connected", async () => {
    writeHostAlive(dir, 5000);
    const watch = startPermissionWatch({
      dir,
      now: () => 5000,
      phoneCount: () => 0,
      show: () => {
        throw new Error("should not show");
      },
      waitMs: 1000,
      intervalMs: 10,
    });
    writeFileSync(
      join(dir, "r3.request.json"),
      JSON.stringify({
        id: "r3",
        tool: "Bash",
        summary: "c",
        session: null,
        folder: "",
        createdAt: 1,
      }),
    );
    await waitFor(() => readdirSync(dir).includes("r3.decision.json"));
    watch.stop();
    expect(JSON.parse(readFileSync(join(dir, "r3.decision.json"), "utf8"))).toEqual({
      decision: "ask",
    });
  });
});

async function waitFor(check: () => boolean): Promise<void> {
  const until = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > until) throw new Error("timed out waiting for the bridge");
    await new Promise((r) => setTimeout(r, 5));
  }
}

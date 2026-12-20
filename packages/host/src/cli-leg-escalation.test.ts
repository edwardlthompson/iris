import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PermissionRequest } from "@iris/adapter-acp";
import {
  leavesSandbox,
  needsFreshApproval,
  writesThroughSymlinkOut,
} from "./cli-leg-escalation.js";

function req(title: string, kind: string, rawInput: unknown): PermissionRequest {
  return {
    id: 1,
    sessionId: "s",
    toolCall: { toolCallId: "t", title, kind, rawInput },
    options: [],
  };
}

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("Codex 0.179.0+ sandbox escalation", () => {
  it("flags a command retried outside the sandbox", () => {
    expect(
      leavesSandbox(req("npm test", "execute", { sandbox_permissions: "require_escalated" })),
    ).toBe(true);
    expect(leavesSandbox(req("Retry npm test outside the sandbox", "execute", {}))).toBe(true);
    expect(leavesSandbox(req("npm test", "execute", { command: "npm test" }))).toBe(false);
  });

  it("asks afresh for a write that resolves outside the workspace, even through a symlink", () => {
    const base = mkdtempSync(join(tmpdir(), "iris-esc-"));
    dirs.push(base);
    const ws = join(base, "ws");
    const outside = join(base, "outside");
    mkdirSync(ws);
    mkdirSync(outside);
    let linked = true;
    try {
      symlinkSync(outside, join(ws, "link"), "junction");
    } catch {
      linked = false;
    }
    expect(writesThroughSymlinkOut(req("edit", "edit", { path: "src/a.ts" }), ws)).toBe(false);
    expect(writesThroughSymlinkOut(req("edit", "edit", { path: "../outside/a.ts" }), ws)).toBe(
      true,
    );
    if (linked) {
      expect(writesThroughSymlinkOut(req("edit", "edit", { path: "link/a.ts" }), ws)).toBe(true);
    }
    expect(needsFreshApproval(req("read", "read", { path: "../outside/a.ts" }), ws)).toBeNull();
  });
});

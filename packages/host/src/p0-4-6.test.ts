import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readAutonomyFiles, saveAutonomyFile } from "./autonomy-files.js";
import { evaluateCommandPolicy } from "./pool-policy.js";
import {
  killShellSession,
  listShellSessions,
  readShellSession,
  startShellSession,
} from "./pool-shells.js";

describe("p0-2 to p0-6 features", () => {
  it("reads and saves HEARTBEAT.md / SOUL.md / USER.md safely", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-aut-"));
    expect(saveAutonomyFile("HEARTBEAT.md", "- Check tests", dir).ok).toBe(true);
    expect(saveAutonomyFile("../evil.txt", "x", dir).ok).toBe(false);
    expect(readAutonomyFiles(dir).heartbeat).toBe("- Check tests");
  });

  it("enforces hard-deny and .iris/permissions.json rules", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-pol-"));
    fs.mkdirSync(path.join(dir, ".iris"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, ".iris", "permissions.json"),
      JSON.stringify({ allow: ["git status"], deny: ["curl http://evil"] }),
      "utf8",
    );
    expect(evaluateCommandPolicy("rm -rf /", dir).decision).toBe("deny");
    expect(evaluateCommandPolicy("curl http://evil.com", dir).decision).toBe("deny");
    expect(evaluateCommandPolicy("git status -s", dir).decision).toBe("allow");
  });

  it("starts, reads, lists, and kills persistent background shell sessions", async () => {
    const started = startShellSession("echo hello_pty", process.cwd());
    expect(started.id).toBeTruthy();
    // Poll for the output: a fixed pause is too short when the machine is busy.
    const deadline = Date.now() + 10_000;
    let output = readShellSession(started.id);
    while (!output.includes("hello_pty") && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
      output = readShellSession(started.id);
    }
    expect(output).toContain("hello_pty");
    expect(listShellSessions()).toContain(started.id);
    expect(killShellSession(started.id)).toContain("Killed");
  });
});

import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { keepAwakeCommand, startKeepAwake } from "./keep-awake.js";

function decodeEncodedCommand(args: string[]): string {
  const at = args.indexOf("-EncodedCommand");
  return Buffer.from(args[at + 1] ?? "", "base64").toString("utf16le");
}

describe("keepAwakeCommand (Sprint 26, row 20)", () => {
  it("holds the system awake on Windows with SetThreadExecutionState, and ends with the host", () => {
    const cmd = keepAwakeCommand("win32", 4321);
    expect(cmd?.command).toBe("powershell.exe");
    const script = decodeEncodedCommand(cmd!.args);
    // 2147483649 is 0x80000001: ES_CONTINUOUS | ES_SYSTEM_REQUIRED. The system stays awake; the display may sleep.
    // It is written as a decimal inside an explicit [uint32] cast, so PowerShell cannot read it as a signed int.
    expect(script).toContain("SetThreadExecutionState([uint32]2147483649)");
    expect(script).not.toContain("ES_DISPLAY_REQUIRED");
    expect(script).toContain("Get-Process -Id 4321");
  });

  it("uses caffeinate on macOS, tied to the host process", () => {
    expect(keepAwakeCommand("darwin", 4321)).toEqual({
      command: "caffeinate",
      args: ["-i", "-w", "4321"],
    });
  });

  it("uses systemd-inhibit on Linux, tied to the host process (#119 / C-027)", () => {
    const cmd = keepAwakeCommand("linux", 4321);
    expect(cmd?.command).toBe("systemd-inhibit");
    expect(cmd?.args.join(" ")).toContain("kill -0 4321");
  });

  it("has no helper elsewhere, so it reports that it cannot keep the machine awake", () => {
    expect(keepAwakeCommand("freebsd" as NodeJS.Platform, 1)).toBeNull();
  });
});

describe("startKeepAwake", () => {
  it("starts the helper and kills it on stop", () => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    const spawn = vi.fn(() => child as never);
    const awake = startKeepAwake({ platform: "win32", hostPid: 99, spawn: spawn as never });
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(awake.active).toBe(true);
    awake.stop();
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(awake.active).toBe(false);
  });

  it("starts nothing where there is no helper", () => {
    const spawn = vi.fn();
    const awake = startKeepAwake({ platform: "freebsd" as NodeJS.Platform, spawn: spawn as never });
    expect(spawn).not.toHaveBeenCalled();
    expect(awake.active).toBe(false);
  });

  it("reports inactive when the helper cannot start", () => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    const awake = startKeepAwake({ platform: "win32", spawn: (() => child) as never });
    child.emit("error", Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
    expect(awake.active).toBe(false);
  });
});

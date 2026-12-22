import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { clipOutput, OutputCapture } from "./pool-output.js";
import {
  countsAsVerification,
  formatCommandDiagnostic,
  normalizeWindowsShellCommand,
  timeoutMessage,
} from "./pool-tool-repair.js";
import { runOsSandboxedCommand } from "./os-sandbox.js";
import { runLockedCommand } from "./pool-tools.js";

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-cmd-out-"));
  dirs.push(dir);
  return dir;
}

/** About 120,000 characters of output, then one last line the model needs to see. */
const NOISY =
  "for(let i=0;i<3000;i++)console.log('line '+i+' xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');console.log('FINAL-LINE-OK')";

describe("OutputCapture", () => {
  it("keeps everything while the output is small", () => {
    const cap = new OutputCapture(100, 100);
    cap.push("hello ");
    cap.push("world");
    expect(cap.text()).toBe("hello world");
  });

  it("keeps the start and the end of long output and says how much it left out", () => {
    const cap = new OutputCapture(10, 20);
    cap.push("0123456789".repeat(10));
    const text = cap.text();
    expect(text.startsWith("0123456789")).toBe(true);
    expect(text.endsWith("0123456789".repeat(2))).toBe(true);
    expect(text).toContain("70 characters left out");
  });

  it("gives the same result whatever the chunk size", () => {
    const whole = new OutputCapture(10, 20);
    whole.push("abcdefghij".repeat(10));
    const pieces = new OutputCapture(10, 20);
    for (let i = 0; i < 100; i += 7) pieces.push("abcdefghij".repeat(10).slice(i, i + 7));
    expect(pieces.text()).toBe(whole.text());
  });
});

describe("clipOutput", () => {
  it("returns short text unchanged", () => {
    expect(clipOutput("short", 100)).toBe("short");
  });

  it("keeps both ends of long text", () => {
    const text = `START${"x".repeat(5000)}END`;
    const clipped = clipOutput(text, 1000);
    expect(clipped.startsWith("START")).toBe(true);
    expect(clipped.endsWith("END")).toBe(true);
    expect(clipped).toContain("characters left out");
    expect(clipped.length).toBeLessThan(1100);
  });
});

describe("a command that prints a lot", () => {
  it("returns the start and the final lines when it passes", async () => {
    const out = await runLockedCommand(`node -e "${NOISY}"`, scratch(), {
      turbo: true,
      allowWorktree: true,
    });
    expect(out).toContain("line 0 ");
    expect(out).toContain("FINAL-LINE-OK");
    expect(out).toContain("characters left out");
    expect(out.length).toBeLessThan(9000);
  });

  it("shows the lines that say why it failed, not the middle of the output", async () => {
    const out = await runLockedCommand(
      `node -e "${NOISY};console.error('SUMMARY: 1 check failed');process.exit(3)"`,
      scratch(),
      { turbo: true, allowWorktree: true },
    );
    expect(out.startsWith("Command failed:")).toBe(true);
    expect(out).toContain("exit=3");
    expect(out).toContain("SUMMARY: 1 check failed");
    expect(out.length).toBeLessThanOrEqual(6000);
  });

  it("keeps a character whole when its bytes arrive in two chunks", async () => {
    const out = await runLockedCommand(
      `node -e "process.stdout.write(Buffer.from([0xe2,0x82]));setTimeout(()=>process.stdout.write(Buffer.from([0xac])),150)"`,
      scratch(),
      { turbo: true, allowWorktree: true },
    );
    expect(out).toContain("€");
    expect(out).not.toContain("\uFFFD");
  });
});

describe("formatCommandDiagnostic", () => {
  const base = { cwd: "C:/repo", exitCode: 255, durationMs: 84, stderr: "" };

  it("explains that cmd.exe has no POSIX filters when a pipe to tail fails", () => {
    const out = formatCommandDiagnostic({
      ...base,
      cmd: "bash scripts/verify.sh 2>&1 | tail -50",
      stdout:
        "'tail' is not recognized as an internal or external command,\noperable program or batch file.",
    });
    expect(out).toContain("cmd.exe");
    expect(out).toContain("'tail'");
    expect(out).toMatch(/Drop the pipe/);
    expect(out).not.toContain("PowerShell syntax");
  });

  it("keeps the general hint for any other missing program", () => {
    const out = formatCommandDiagnostic({
      ...base,
      cmd: "frobnicate --now",
      stdout:
        "'frobnicate' is not recognized as an internal or external command,\noperable program or batch file.",
    });
    expect(out).toContain("Tool not on PATH");
    expect(out).not.toContain("Drop the pipe");
  });

  it("keeps the last lines of long output within a size the model can use", () => {
    const stdout = [
      ...Array.from({ length: 120 }, (_, i) => `row ${i} ${"y".repeat(190)}`),
      "LAST-LINE-OF-OUTPUT",
    ].join("\n");
    const out = formatCommandDiagnostic({ ...base, exitCode: 1, cmd: "run", stdout });
    expect(out).toContain("LAST-LINE-OF-OUTPUT");
    expect(out.length).toBeLessThan(5500);
  });

  // A model ends a command with a pager or a filter out of habit. When the first part fails, its error text goes
  // into that filter and is lost, so the model sees only "(no output)" and tries the same thing again.
  it.each([
    ["more", 'cd /d "C:\\repo" && gradlew.bat test 2>&1 | more'],
    ["findstr", 'gradlew test 2>&1 | findstr /C:"PASSED" /C:"FAILED"'],
    ["select-object", "dir missing | Select-Object -Last 100"],
  ])("says a '%s' filter can hide the cause when a failed command printed nothing", (name, cmd) => {
    const out = formatCommandDiagnostic({ ...base, cmd, stdout: "" });
    expect(out).toContain("(no output)");
    expect(out).toMatch(/HINT: The command printed nothing/);
    expect(out).toContain(`'${name}'`);
    expect(out).toMatch(/without the pipe/);
  });

  it("adds no filter hint when the command has no pipe", () => {
    const out = formatCommandDiagnostic({
      ...base,
      exitCode: 1,
      cmd: "frobnicate --now",
      stdout: "",
    });
    expect(out).toContain("(no output)");
    expect(out).not.toContain("without the pipe");
  });

  it("adds no filter hint when the command did print something", () => {
    const out = formatCommandDiagnostic({
      ...base,
      exitCode: 1,
      cmd: "gradlew test 2>&1 | findstr FAILED",
      stdout: "FAILED: RealFeedsTest",
    });
    expect(out).toContain("FAILED: RealFeedsTest");
    expect(out).not.toContain("without the pipe");
  });

  it("explains Windows cmd.exe `./` failure and silent exit 255", () => {
    const dotErr = formatCommandDiagnostic({
      ...base,
      exitCode: 1,
      cmd: "cd /d examples/android && ./gradlew.bat :app:compileDebugKotlin",
      stdout: "'.' is not recognized as an internal or external command,",
    });
    expect(dotErr).toContain(".\\gradlew.bat");

    const silent255 = formatCommandDiagnostic({
      ...base,
      exitCode: 255,
      cmd: "gradlew.bat test",
      stdout: "",
    });
    expect(silent255).toContain("exited 255");
  });

  it("pins root compiler error lines before a noisy overload dump tail", () => {
    const noisyTail = Array.from(
      { length: 90 },
      (_, i) => `fun Route.overload${i}(path: String, body: () -> Unit): Route`,
    ).join("\n");
    const stdout = [
      "Compiling...",
      "e: file:///C:/repo/LanHubHost.kt:55:35 Unresolved reference 'ignoreUnknownKeys'.",
      "e: file:///C:/repo/LanHubHost.kt:113:41 Unresolved reference 'JsonObject'.",
      noisyTail,
      "BUILD FAILED in 19s",
    ].join("\n");
    const out = formatCommandDiagnostic({
      ...base,
      exitCode: 1,
      cmd: "gradlew.bat :composeApp:compileKotlin --no-daemon",
      stdout,
    });
    expect(out).toContain("[Key error lines]");
    expect(out).toContain("Unresolved reference 'ignoreUnknownKeys'");
    expect(out).toContain("BUILD FAILED in 19s");
  });
});

describe("normalizeWindowsShellCommand", () => {
  it("rewrites unquoted `./*.bat` / `.cmd` / `.exe` at command boundaries on win32 only", () => {
    expect(
      normalizeWindowsShellCommand(
        "cd /d examples/android && ./gradlew.bat :app:compileDebugKotlin --no-daemon",
        "win32",
      ),
    ).toBe("cd /d examples/android && .\\gradlew.bat :app:compileDebugKotlin --no-daemon");
    expect(normalizeWindowsShellCommand('echo "./gradlew.bat" && ./run.cmd', "win32")).toBe(
      'echo "./gradlew.bat" && .\\run.cmd',
    );
    expect(normalizeWindowsShellCommand("./gradlew.bat test", "linux")).toBe("./gradlew.bat test");
    expect(normalizeWindowsShellCommand("./gradlew test", "win32")).toBe("./gradlew test");
  });
});

describe("runOsSandboxedCommand diagnostics", () => {
  it("returns structured formatCommandDiagnostic output on non-zero exit", async () => {
    const out = await runOsSandboxedCommand(
      'node -e "console.error(\'SANDBOX-BOOM\');process.exit(7)"',
      scratch(),
      { timeoutMs: 15_000 },
    );
    expect(out).toContain("Command failed:");
    expect(out).toContain("exit=7");
    expect(out).toContain("SANDBOX-BOOM");
  });
});

describe("detached grandchild pipe safety", () => {
  it("settles shortly after exit even if a spawned child keeps stdout open", async () => {
    const t0 = Date.now();
    const out = await runLockedCommand(
      'node -e "require(\'node:child_process\').spawn(process.execPath,[\'-e\',\'setTimeout(()=>process.exit(0),5000)\'],{cwd:require(\'node:os\').tmpdir(),detached:true,stdio:[\'ignore\',\'inherit\',\'inherit\']}).unref();console.log(\'PARENT-DONE\')"',
      scratch(),
      { turbo: true, allowWorktree: true, timeoutMs: 15_000 },
    );
    expect(out).toContain("PARENT-DONE");
    expect(Date.now() - t0).toBeLessThan(3_500);
  });
});

describe("countsAsVerification", () => {
  it("counts a passing check", () => {
    expect(countsAsVerification("pnpm test", "Tests 12 passed", false)).toBe(true);
    expect(
      countsAsVerification("npx tsc --noEmit -p packages/host/tsconfig.json", "(no output)", false),
    ).toBe(true);
  });

  it("does not count a command that failed", () => {
    expect(countsAsVerification("pnpm test", "Command failed: exit=1", true)).toBe(false);
  });

  it("does not count a command that is not a check", () => {
    expect(countsAsVerification("dir /b src", "a.ts", false)).toBe(false);
    expect(countsAsVerification("git checkout main", "Switched to branch 'main'", false)).toBe(
      false,
    );
  });

  it.each([
    "npx tsc --noEmit -p packages/host/tsconfig.json",
    "cargo check",
    "python3 scripts/check_x.py",
    "pytest -q",
    "gradlew.bat :shared:domain:compileKotlin",
  ])("counts a compile, type check or linter: %s", (cmd) => {
    expect(countsAsVerification(cmd, "done", false)).toBe(true);
  });

  it("does not count a command that never ran", () => {
    expect(countsAsVerification("pnpm test", "Denied", false)).toBe(false);
    expect(countsAsVerification("pnpm test", "Rejected: blocked by policy", false)).toBe(false);
    expect(countsAsVerification("pnpm test", "Blocked by PreToolUse hook: no", false)).toBe(false);
  });

  it("does not count a check whose output a pipe filter swallowed", () => {
    // The run of 2026-12-18: the filter's own exit code came back, so a check that never ran looked like a pass,
    // and the host then skipped its own "you changed files but never verified them" nudge.
    const cmd = 'python3 scripts/verify.sh 2>&1 | findstr /C:"PASSED" /C:"FAILED" | more +20';
    expect(countsAsVerification(cmd, "(no output)", false)).toBe(false);
  });

  it("counts a piped check that printed something", () => {
    expect(countsAsVerification("pnpm test 2>&1 | tail -n 5", "Tests 12 passed", false)).toBe(true);
  });
});

describe("timeoutMessage", () => {
  it("says how long the command ran and what to do about a command that needs longer", () => {
    const msg = timeoutMessage(120_000);
    expect(msg).toContain("Timed out after 120s.");
    expect(msg).toMatch(/smaller|shorter|one test|one module/i);
    expect(msg).toContain("shell_session");
  });

  it("rounds to whole seconds", () => {
    expect(timeoutMessage(1_500)).toContain("after 2s.");
  });
});

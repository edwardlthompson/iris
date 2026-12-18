import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { clipOutput, OutputCapture } from "./pool-output.js";
import { formatCommandDiagnostic } from "./pool-tool-repair.js";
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
});

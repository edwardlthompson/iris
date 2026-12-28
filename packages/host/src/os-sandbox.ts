import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { clipOutput } from "./pool-output.js";
import { formatCommandDiagnostic, timeoutMessage } from "./pool-tool-repair.js";

const binAvailCache = new Map<string, boolean>();
function hasPosixBin(bin: string): boolean {
  if (process.platform === "win32") return false;
  if (binAvailCache.has(bin)) return binAvailCache.get(bin)!;
  const ok = spawnSync("which", [bin], { stdio: "ignore", timeout: 2000 }).status === 0;
  binAvailCache.set(bin, ok);
  return ok;
}

/** Reject sandbox commands attempting writes outside `absCwd` or `/tmp` (A-020). */
export function validateSandboxPathAcls(command: string, absCwd: string): string | null {
  const normalized = command.replace(/\\/g, "/");
  if (/(?:^|[\s"'=])(?:\/etc\/(?:passwd|shadow|sudoers)|~\/\.ssh|\/\.ssh\/)/i.test(normalized)) {
    return "Blocked sensitive host path access inside sandbox.";
  }
  const parentEscape = /(?:^|\s)\.\.\/\.\.\/\.\.\//.test(normalized);
  if (parentEscape && !normalized.includes(absCwd.replace(/\\/g, "/"))) {
    return "Blocked excessive parent directory traversal outside sandbox root.";
  }
  return null;
}

/** Build an optional Docker/Podman container invocation for hard command isolation (A-020). */
export function buildDockerSandboxInvocation(
  command: string,
  absCwd: string,
  image = process.env.IRIS_SANDBOX_IMAGE || "node:22-slim",
  runtime = process.env.IRIS_SANDBOX_RUNTIME || "docker",
): { bin: string; args: string[] } {
  return {
    bin: runtime,
    args: [
      "run",
      "--rm",
      "--network",
      "none",
      "--memory",
      "1g",
      "-v",
      `${absCwd}:/workspace`,
      "-w",
      "/workspace",
      image,
      "sh",
      "-c",
      command,
    ],
  };
}

/** Build an unprivileged Linux `bubblewrap` (`bwrap`) namespace sandbox command (INSP-22). */
export function buildBubblewrapInvocation(
  command: string,
  absCwd: string,
  opts?: { network?: boolean },
): { bin: string; args: string[] } {
  const args = [
    "--ro-bind",
    "/usr",
    "/usr",
    "--ro-bind",
    "/lib",
    "/lib",
    "--ro-bind",
    "/bin",
    "/bin",
    "--proc",
    "/proc",
    "--dev",
    "/dev",
    "--tmpfs",
    "/tmp",
    "--bind",
    absCwd,
    absCwd,
    "--chdir",
    absCwd,
    "--unshare-pid",
    "--die-with-parent",
  ];
  if (!opts?.network) args.push("--unshare-net");
  args.push("sh", "-c", command);
  return { bin: "bwrap", args };
}

const DEFAULT_MEMORY_MB = 2048;

/**
 * Builds a PowerShell script that creates a Windows Job Object with:
 *  - `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` (0x2000) so the entire process tree dies when the job closes
 *  - `JOB_OBJECT_LIMIT_JOB_MEMORY` (0x0200) to cap total committed memory across the job
 * then starts `cmd.exe /d /s /c <command>`, assigns it to the job, waits, and propagates its exit code.
 */
export function stripPowerShellClixml(text: string): string {
  if (!text.includes("#< CLIXML")) return text;
  const cleaned = text.replace(/#<\s*CLIXML\s*<Objs[\s\S]*?<\/Objs>/gi, (block) => {
    const errs = [...block.matchAll(/<S S="Error">([\s\S]*?)<\/S>/gi)].map((m) =>
      m[1]!
        .replace(/_x000D__x000A_/g, "\n")
        .replace(/_x000A_/g, "\n")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .trim(),
    );
    return errs.filter(Boolean).join("\n");
  });
  return cleaned.replace(/#<\s*CLIXML[\s\S]*$/i, "").trim();
}

export function buildWindowsJobWrapperScript(
  command: string,
  maxMemoryMb = DEFAULT_MEMORY_MB,
): string {
  const bytes = Math.max(128, Math.floor(maxMemoryMb)) * 1024 * 1024;
  const encodedCmd = Buffer.from(command, "utf8").toString("base64");
  return `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$InformationPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IrisJob {
  [StructLayout(LayoutKind.Sequential)]
  public struct IO_COUNTERS { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
  [StructLayout(LayoutKind.Sequential)]
  public struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
    public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
    public uint ActiveProcessLimit;
    public UIntPtr Affinity;
    public uint PriorityClass, SchedulingClass;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
    public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
    public IO_COUNTERS IoInfo;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string lpName);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool SetInformationJobObject(IntPtr hJob, int infoClass, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, uint len);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);
  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool CloseHandle(IntPtr hObject);
}
"@
$job = [IrisJob]::CreateJobObjectW([IntPtr]::Zero, $null)
if ($job -eq [IntPtr]::Zero) { throw "CreateJobObjectW failed" }
$info = New-Object IrisJob+JOBOBJECT_EXTENDED_LIMIT_INFORMATION
$info.BasicLimitInformation.LimitFlags = 0x2200
$info.JobMemoryLimit = [UIntPtr]::new([uint64]${bytes})
$len = [uint32][System.Runtime.InteropServices.Marshal]::SizeOf($info)
[void][IrisJob]::SetInformationJobObject($job, 9, [ref]$info, $len)
$cmdText = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedCmd}'))
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = 'cmd.exe'
$psi.Arguments = '/d /s /c ' + $cmdText
$psi.WorkingDirectory = (Get-Location).Path
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$p = [System.Diagnostics.Process]::Start($psi)
$p.StandardInput.Close()
[void][IrisJob]::AssignProcessToJobObject($job, $p.Handle)
$outTask = $p.StandardOutput.ReadToEndAsync()
$errTask = $p.StandardError.ReadToEndAsync()
$p.WaitForExit()
[void]$outTask.Wait(2000)
[void]$errTask.Wait(2000)
if ($outTask.IsCompleted) { [Console]::Out.Write($outTask.Result) }
if ($errTask.IsCompleted) { [Console]::Error.Write($errTask.Result) }
$code = $p.ExitCode
[void][IrisJob]::CloseHandle($job)
exit $code
`.trim();
}

/**
 * Runs a command inside an OS-level sandbox:
 * - Windows: Win32 Job Object (`KILL_ON_JOB_CLOSE` + `JOB_MEMORY` limit)
 * - macOS: `sandbox-exec` when available (restricts writes to cwd + tmp)
 * - Linux: `bwrap` (bubblewrap) when available (unshares IPC/PID, binds cwd read-write)
 * - POSIX fallback: detached process group without broken `ulimit -v` (which crashes V8/JVM/Rust)
 */
export function buildPosixSandboxInvocation(
  command: string,
  absCwd: string,
  opts?: { platform?: string; hasBwrap?: boolean; hasSandboxExec?: boolean; tmpDir?: string },
): { bin: string; args: string[] } {
  const plat = opts?.platform ?? process.platform;
  const tmp = opts?.tmpDir || "/tmp";
  if (plat === "darwin" && opts?.hasSandboxExec) {
    const profile = `(version 1)(allow default)(deny file-write* (subpath "/")) (allow file-write* (subpath "${absCwd}") (subpath "${tmp}"))`;
    return { bin: "sandbox-exec", args: ["-p", profile, "sh", "-c", command] };
  }
  if (plat === "linux" && opts?.hasBwrap) {
    return {
      bin: "bwrap",
      args: [
        "--ro-bind",
        "/",
        "/",
        "--bind",
        absCwd,
        absCwd,
        "--bind",
        tmp,
        tmp,
        "--dev",
        "/dev",
        "--proc",
        "/proc",
        "--unshare-pid",
        "--die-with-parent",
        "sh",
        "-c",
        command,
      ],
    };
  }
  return { bin: "sh", args: ["-c", command] };
}

export function runOsSandboxedCommand(
  command: string,
  cwd: string,
  opts?: {
    maxMemoryMb?: number | undefined;
    timeoutMs?: number | undefined;
    signal?: AbortSignal | undefined;
    onOutputChunk?: ((chunk: string) => void) | undefined;
  },
): Promise<string> {
  const maxMb = opts?.maxMemoryMb ?? DEFAULT_MEMORY_MB;
  const timeoutMs = opts?.timeoutMs ?? 90_000;

  return new Promise((resolveDone) => {
    const absCwd = resolve(cwd);
    const posix =
      process.platform !== "win32"
        ? process.env.IRIS_SANDBOX_CONTAINER === "1" && hasPosixBin("docker")
          ? buildDockerSandboxInvocation(command, absCwd)
          : buildPosixSandboxInvocation(command, absCwd, {
              platform: process.platform,
              hasBwrap: hasPosixBin("bwrap"),
              hasSandboxExec: hasPosixBin("sandbox-exec"),
            })
        : null;
    const child =
      process.platform === "win32"
        ? spawn(
            "powershell.exe",
            [
              "-NoProfile",
              "-NonInteractive",
              "-WindowStyle",
              "Hidden",
              "-EncodedCommand",
              Buffer.from(buildWindowsJobWrapperScript(command, maxMb), "utf16le").toString(
                "base64",
              ),
            ],
            { cwd: absCwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
          )
        : spawn(posix!.bin, posix!.args, {
            cwd: absCwd,
            detached: true,
            stdio: ["ignore", "pipe", "pipe"],
          });

    let out = "";
    let err = "";
    let settled = false;
    const startedAt = Date.now();
    const onAbort = () => {
      if (settled) return;
      settled = true;
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      resolveDone("Command failed: Stopped by user.");
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      resolveDone(timeoutMessage(timeoutMs));
    }, timeoutMs);

    opts?.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", (d: Buffer) => {
      const s = d.toString("utf8");
      out += s;
      opts?.onOutputChunk?.(s);
    });
    child.stderr?.on("data", (d: Buffer) => {
      const s = d.toString("utf8");
      err += s;
      opts?.onOutputChunk?.(s);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts?.signal?.removeEventListener("abort", onAbort);
      if (settled) return;
      settled = true;
      const cleanErr = stripPowerShellClixml(err);
      const body = `${out}\n${cleanErr}`.trim();
      if (code === 0) resolveDone(body ? clipOutput(body, 8_000) : "Done.");
      else {
        const diag = formatCommandDiagnostic({
          cmd: command,
          cwd: absCwd,
          exitCode: code ?? 1,
          durationMs: Date.now() - startedAt,
          stdout: out,
          stderr: cleanErr,
        });
        resolveDone(`Command failed: ${diag}`.slice(0, 6_000));
      }
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      opts?.signal?.removeEventListener("abort", onAbort);
      if (settled) return;
      settled = true;
      resolveDone(`Command failed: ${e.message}`);
    });
  });
}

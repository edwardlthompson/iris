import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export type AcpLaunch = {
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string | undefined>;
};

/** Windows .cmd and .bat shims must run through cmd.exe. Node refuses to spawn them directly (EINVAL). */
export function commandLine(command: string, args: string[]): { file: string; args: string[] } {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(command)) {
    return { file: "cmd.exe", args: ["/d", "/c", command, ...args] };
  }
  return { file: command, args };
}

const KEEP_ENV = [
  "PATH",
  "Path",
  "PATHEXT",
  "SYSTEMROOT",
  "SystemRoot",
  "COMSPEC",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "TEMP",
  "TMP",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "USERNAME",
  "LANG",
  "LC_ALL",
  "PROGRAMDATA",
  "XDG_CONFIG_HOME",
];

/** Only the variables a CLI needs to run. API keys in the host's environment do not reach the agent. */
export function minimalEnv(
  extra: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {};
  for (const key of KEEP_ENV) if (process.env[key] !== undefined) env[key] = process.env[key];
  return { ...env, ...extra };
}

export function spawnAcp(launch: AcpLaunch): ChildProcessWithoutNullStreams {
  const cmd = commandLine(launch.command, launch.args);
  return spawn(cmd.file, cmd.args, {
    cwd: launch.cwd,
    env: (launch.env ?? minimalEnv()) as NodeJS.ProcessEnv,
    windowsHide: true,
    shell: false,
    stdio: ["pipe", "pipe", "pipe"],
    // On POSIX the agent gets its own process group, so the whole group can be killed.
    detached: process.platform !== "win32",
  });
}

/** Kills the process and everything it started. taskkill /T walks the tree on Windows. */
export function killTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
        timeout: 5_000,
      });
    } catch {
      /* already gone */
    }
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
}

import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";

/** A keep-awake helper. `active` is false once it has stopped, failed, or was never started. */
export interface KeepAwake {
  readonly active: boolean;
  stop(): void;
}

export interface KeepAwakeCommand {
  command: string;
  args: string[];
}

/** ES_CONTINUOUS | ES_SYSTEM_REQUIRED: the system stays awake while the helper runs. The display may still sleep. */
const WINDOWS_STAY_AWAKE = 0x80000001;
const WINDOWS_HOST_CHECK_SECONDS = 20;

function encodeScript(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

/** A PowerShell script that holds the system awake, and exits when the host process has gone. */
function windowsScript(hostPid: number): string {
  const signature =
    '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);';
  return [
    `$power = Add-Type -Name IrisPower -Namespace Iris -PassThru -MemberDefinition '${signature}'`,
    `[void]$power::SetThreadExecutionState([uint32]${WINDOWS_STAY_AWAKE})`,
    `while (Get-Process -Id ${hostPid} -ErrorAction SilentlyContinue) { Start-Sleep -Seconds ${WINDOWS_HOST_CHECK_SECONDS} }`,
  ].join("; ");
}

/**
 * The command that keeps this platform's machine awake, or null where Iris has none (Linux). The helper ends with the
 * host process, so a host that has died does not keep the PC awake.
 */
export function keepAwakeCommand(
  platform: NodeJS.Platform,
  hostPid: number,
): KeepAwakeCommand | null {
  if (platform === "win32") {
    return {
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        encodeScript(windowsScript(hostPid)),
      ],
    };
  }
  if (platform === "darwin") {
    return { command: "caffeinate", args: ["-i", "-w", String(hostPid)] };
  }
  if (platform === "linux") {
    return {
      command: "systemd-inhibit",
      args: [
        "--what=sleep:idle",
        "--who=Iris",
        "--why=Scheduled Iris runs",
        "sh",
        "-c",
        `while kill -0 ${hostPid} 2>/dev/null; do sleep 20; done`,
      ],
    };
  }
  return null;
}

export interface KeepAwakeOpts {
  platform?: NodeJS.Platform;
  /** The process the helper waits for. Unset: this host. */
  hostPid?: number;
  /** Unset: child_process.spawn. Tests pass a fake. */
  spawn?: typeof nodeSpawn;
  log?: (line: string) => void;
}

function inactive(): KeepAwake {
  return { active: false, stop: () => undefined };
}

/** Starts the helper that keeps the PC awake. Where there is none, or it cannot start, `active` is false. */
export function startKeepAwake(opts: KeepAwakeOpts = {}): KeepAwake {
  const command = keepAwakeCommand(opts.platform ?? process.platform, opts.hostPid ?? process.pid);
  if (!command) return inactive();
  let helper: ChildProcess;
  try {
    helper = (opts.spawn ?? nodeSpawn)(command.command, command.args, {
      windowsHide: true,
      stdio: "ignore",
    });
  } catch (err) {
    opts.log?.(`keep-awake did not start: ${String(err)}`);
    return inactive();
  }
  let running = true;
  helper.on("error", (err: Error) => {
    running = false;
    opts.log?.(`keep-awake stopped: ${err.message}`);
  });
  helper.on("exit", () => {
    running = false;
  });
  return {
    get active() {
      return running;
    },
    stop() {
      running = false;
      helper.kill();
    },
  };
}

/**
 * Keeps the PC awake while `anyEnabled()` is true. Call `sync()` now and then: it starts the helper when a schedule is on,
 * starts another if the last one stopped, and stops it when the last schedule is off.
 */
export function createScheduleKeepAwake(opts: {
  anyEnabled: () => boolean;
  start?: (() => KeepAwake) | undefined;
}): { sync(): void; stop(): void; readonly active: boolean } {
  const start = opts.start ?? (() => startKeepAwake());
  let awake: KeepAwake | null = null;
  return {
    sync(): void {
      if (opts.anyEnabled()) {
        if (!awake || !awake.active) awake = start();
      } else if (awake) {
        awake.stop();
        awake = null;
      }
    },
    stop(): void {
      awake?.stop();
      awake = null;
    },
    get active(): boolean {
      return awake?.active ?? false;
    },
  };
}

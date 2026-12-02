import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { backoffMs } from "@iris/relay-core";
import { isRateLimited, parseQuickTunnelUrl } from "./tunnel-parse.js";

/** starting; up (the address is known); restarting after an exit; not_installed; or stopped. */
export type TunnelState = "starting" | "up" | "restarting" | "not_installed" | "stopped";

export interface QuickTunnelOpts {
  /** The host's port on this PC. cloudflared forwards the tunnel to it on 127.0.0.1. */
  port: number;
  /** The cloudflared program. Unset: IRIS_CLOUDFLARED, else "cloudflared" from PATH. */
  binary?: string;
  /** Starts a process. Unset: child_process.spawn. */
  spawn?: typeof nodeSpawn;
  /** Gets the WebSocket address when cloudflared prints it, and null when it is withdrawn. */
  onUrl: (url: string | null) => void;
  onState: (state: TunnelState, detail?: string) => void;
  log?: ((line: string) => void) | undefined;
  /** The longest wait before a restart. Unset: one minute. */
  maxBackoffMs?: number;
}

export interface QuickTunnel {
  /** Stops cloudflared, withdraws the address and cancels a pending restart. */
  stop(): void;
  state(): TunnelState;
  url(): string | null;
}

const RESTART_BASE_MS = 1_000;
const RESTART_CAP_MS = 60_000;

/** Every cloudflared this process started and has not seen exit, so a host exit does not leave one running. */
const running = new Set<ChildProcess>();
process.on("exit", () => {
  for (const child of running) child.kill();
});

/** The arguments for a quick tunnel to the host's port. --no-autoupdate stops cloudflared replacing itself. */
export function quickTunnelArgs(port: number): string[] {
  return ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`];
}

/**
 * Runs cloudflared as a quick tunnel to the host's port. The address is reported when it appears, withdrawn when the
 * process exits, and a restart waits 1 s, then 2 s, then 4 s, up to the cap. A missing binary is not retried.
 */
export function startQuickTunnel(opts: QuickTunnelOpts): QuickTunnel {
  const binary = opts.binary ?? process.env.IRIS_CLOUDFLARED ?? "cloudflared";
  const spawnProcess = opts.spawn ?? nodeSpawn;
  const maxBackoff = opts.maxBackoffMs ?? RESTART_CAP_MS;
  const log = opts.log ?? (() => undefined);
  let state: TunnelState = "starting";
  let url: string | null = null;
  let child: ChildProcess | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let notInstalled = false;
  let failures = 0;

  function setState(next: TunnelState, detail?: string): void {
    state = next;
    opts.onState(next, detail);
  }

  function withdraw(): void {
    if (url === null) return;
    url = null;
    opts.onUrl(null);
  }

  function onLine(line: string): void {
    if (isRateLimited(line)) {
      log("cloudflared: Cloudflare is rate limiting new tunnels");
      setState("starting", "Cloudflare is rate limiting new tunnels; retrying");
      return;
    }
    const found = parseQuickTunnelUrl(line);
    if (found === null || found === url) return;
    url = found;
    failures = 0;
    log(`cloudflared: tunnel address ${found}`);
    opts.onUrl(found);
    setState("up");
  }

  /** Splits one output stream into lines. Each stream has its own decoder, so a split character is not garbled. */
  function readLines(stream: NodeJS.ReadableStream | null): void {
    if (!stream) return;
    const decoder = new StringDecoder("utf8");
    let pending = "";
    stream.on("data", (chunk: Buffer | string) => {
      pending += typeof chunk === "string" ? chunk : decoder.write(chunk);
      for (let end = pending.indexOf("\n"); end >= 0; end = pending.indexOf("\n")) {
        const line = pending.slice(0, end).replace(/\r$/, "");
        pending = pending.slice(end + 1);
        onLine(line);
      }
    });
  }

  function schedule(reason: string): void {
    if (stopped || notInstalled) return;
    const delay = backoffMs(failures, RESTART_BASE_MS, maxBackoff);
    failures += 1;
    setState("restarting", `${reason}; retry in ${Math.round(delay / 1000)} s`);
    timer = setTimeout(() => {
      timer = null;
      launch();
    }, delay);
  }

  function fail(err: NodeJS.ErrnoException): void {
    if (err.code === "ENOENT") {
      notInstalled = true;
      withdraw();
      setState("not_installed", `cloudflared was not found (${binary})`);
      return;
    }
    schedule(err.message);
  }

  function launch(): void {
    if (stopped) return;
    setState("starting");
    let proc: ChildProcess;
    try {
      proc = spawnProcess(binary, quickTunnelArgs(opts.port), {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      fail(err as NodeJS.ErrnoException);
      return;
    }
    child = proc;
    running.add(proc);
    readLines(proc.stdout);
    readLines(proc.stderr);
    // A process that failed to start may report both an error and an exit. Only the first one acts.
    proc.on("error", (err: NodeJS.ErrnoException) => {
      if (child !== proc) return;
      child = null;
      running.delete(proc);
      fail(err);
    });
    proc.on("exit", (code, signal) => {
      running.delete(proc);
      if (child !== proc) return;
      child = null;
      const why = `cloudflared exited (${code ?? signal ?? "unknown"})`;
      log(why);
      withdraw();
      schedule(why);
    });
  }

  launch();
  return {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
      const live = child;
      child = null;
      if (live) {
        running.delete(live);
        live.kill();
      }
      withdraw();
      setState("stopped");
    },
    state: () => state,
    url: () => url,
  };
}

import { spawn as nodeSpawn, type SpawnOptions } from "node:child_process";

/**
 * Runs detached after the host exits. It waits for the old host process to go, then starts the same CLI again with no
 * window. Passed to `node -e`, so argv is [node, pid, cli, cwd]. If the old host will not exit, it is stopped after 15 s.
 */
export const RESTART_HELPER_SCRIPT = `
const [pid, cli, cwd] = process.argv.slice(1);
const { spawn } = require("node:child_process");
const alive = (p) => { try { process.kill(Number(p), 0); return true; } catch { return false; } };
const started = Date.now();
const start = () => {
  spawn(process.execPath, [cli], { cwd, detached: true, stdio: "ignore", windowsHide: true }).unref();
};
const check = () => {
  if (!alive(pid)) return start();
  if (Date.now() - started > 15000) {
    try { process.kill(Number(pid)); } catch {}
    return setTimeout(start, 1500);
  }
  setTimeout(check, 250);
};
check();
`;

export type RestartSpawn = (
  command: string,
  args: string[],
  options: SpawnOptions,
) => { unref(): void };

export type HostRestartPlan = {
  /** The process to wait for: this host. */
  pid: number;
  /** The CLI entry the host was started from (process.argv[1]). */
  cli: string;
  /** The folder the host was started in, so the new one sees the same repo paths. */
  cwd: string;
  /** Stops this host gracefully. Runs after a short delay so the reply to the phone goes out first. */
  stop: () => void;
  /** How long to wait before stopping. Default 500 ms. */
  delayMs?: number;
  /** Test seam. Default: child_process.spawn. */
  spawn?: RestartSpawn;
};

/** Starts the detached helper, then stops this host. The helper starts the new host once this one has gone. */
export function scheduleHostRestart(plan: HostRestartPlan): void {
  const spawn = plan.spawn ?? nodeSpawn;
  spawn(process.execPath, ["-e", RESTART_HELPER_SCRIPT, String(plan.pid), plan.cli, plan.cwd], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
  setTimeout(plan.stop, plan.delayMs ?? 500);
}

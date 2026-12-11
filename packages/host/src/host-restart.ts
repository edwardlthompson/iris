import { spawn as nodeSpawn, type SpawnOptions } from "node:child_process";
import { resolve } from "node:path";

/**
 * Runs detached after the host exits. It waits for the old host process to go, then starts the same CLI again with no
 * window. Passed to `node -e`, so argv is [node, pid, cli, cwd]. If the old host will not exit, it is stopped after 15 s.
 * It then checks that the new host is listening on its port and starts it again (up to 6 tries, 10 s apart) when it is
 * not, so one failed start (a rebuild in progress, a port not yet free) can never leave every device disconnected.
 * Each step is logged to ~/.iris/host-restart.log.
 */
export const RESTART_HELPER_SCRIPT = `
const [pid, cli, cwd] = process.argv.slice(1);
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const os = require("node:os");
const port = Number(process.env.IRIS_PORT || 7842);
const home = process.env.IRIS_HOME || path.join(os.homedir(), ".iris");
const log = (m) => { try { fs.mkdirSync(home, { recursive: true }); fs.appendFileSync(path.join(home, "host-restart.log"), new Date().toISOString() + " " + m + "\\n"); } catch {} };
const alive = (p) => { try { process.kill(Number(p), 0); return true; } catch { return false; } };
const listening = () => new Promise((res) => {
  const s = net.connect({ host: "127.0.0.1", port }, () => { s.destroy(); res(true); });
  s.on("error", () => res(false));
  s.setTimeout(1000, () => { s.destroy(); res(false); });
});
const started = Date.now();
let tries = 0;
// The host may have been started from a folder that is gone now (a release build's temporary checkout). Then the
// checkout recorded in host-root.txt is used instead, so a restart never depends on a deleted path.
const resolveTarget = () => {
  if (fs.existsSync(cli)) return { cli, cwd, fallback: false };
  try {
    const root = fs.readFileSync(path.join(home, "host-root.txt"), "utf8").trim();
    const alt = path.join(root, "packages", "host", "dist", "cli.js");
    if (root && fs.existsSync(alt)) return { cli: alt, cwd: root, fallback: true };
  } catch {}
  return { cli, cwd, fallback: false };
};
const start = () => {
  tries += 1;
  const target = resolveTarget();
  if (!fs.existsSync(target.cli)) { log("try " + tries + ": host entry missing at " + target.cli + " (rebuild in progress?)"); }
  else {
    try {
      if (target.fallback) log("try " + tries + ": " + cli + " is gone; starting from " + target.cli);
      const c = spawn(process.execPath, [target.cli], { cwd: target.cwd, detached: true, stdio: "ignore", windowsHide: true });
      c.unref();
      log("try " + tries + ": started host pid " + c.pid);
    } catch (e) { log("try " + tries + ": spawn failed " + e); }
  }
  setTimeout(verify, 10000);
};
const verify = async () => {
  if (await listening()) { log("host is listening on " + port); return; }
  if (tries >= 6) { log("host did not come up after " + tries + " tries; giving up (desktop watchdog will keep trying)"); return; }
  start();
};
const check = () => {
  if (!alive(pid)) return start();
  if (Date.now() - started > 15000) {
    try { process.kill(Number(pid)); } catch {}
    return setTimeout(start, 1500);
  }
  setTimeout(check, 250);
};
log("restart requested for pid " + pid);
check();
`;

/**
 * True when a checkout sits in a temporary place: a release build's work folder or the OS temp folder. Such a folder is
 * deleted after the build, so it must never be recorded as the host's home (host-root.txt).
 */
export function isTemporaryCheckout(root: string, tmpDir: string, releaseWork: string): boolean {
  const norm = (p: string) => resolve(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const r = norm(root);
  return [tmpDir, releaseWork].some((dir) => {
    const d = norm(dir);
    return r === d || r.startsWith(`${d}/`);
  });
}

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

#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { HostDaemon } from "./daemon.js";
import { isTemporaryCheckout, scheduleHostRestart } from "./host-restart.js";
import { FileKeyStore } from "./keystore.js";
import { configureHoldFile } from "./credit-memory.js";
import { installProcessErrorLog } from "./error-log.js";
import { createLogger } from "./logger.js";
import { startLegUsageRefresh } from "./legs.js";
import {
  BENCHMARK_CHECK_INTERVAL_MS,
  benchmarkRefreshScript,
  irisRepoRoot,
} from "./benchmark-refresh.js";
import { aaTableIsStale } from "./aa-table.js";
import { listTransportRungs, startHostRuntime } from "./runtime.js";
import { hostUsage, wantsHelp } from "./cli-args.js";
import { irisHome } from "./iris-home.js";

/** Publish code for phone auto-pair (`GET /pair-code.json` via serve-phone). */
async function publishPairCode(fingerprint: string, port: number): Promise<void> {
  const rungs = listTransportRungs(port);
  const payload = JSON.stringify({
    code: fingerprint,
    ws: rungs[0]?.ws ?? `ws://127.0.0.1:${port}`,
    rungs,
    ts: Date.now(),
  });
  const dir = irisHome();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "pair-code.json"), payload, "utf8");
}

/**
 * Records where this host's checkout lives (~/.iris/host-root.txt). The desktop app's watchdog reads it to respawn the
 * host, so an installer built in a temporary folder still finds the real checkout after a crash or reboot.
 */
async function publishHostRoot(): Promise<void> {
  const cli = process.argv[1];
  if (!cli) return;
  const root = join(cli, "..", "..", "..", "..");
  // A host run from a release build's temporary checkout would leave a path that is deleted after the build, so the
  // last good root stays on disk instead.
  if (isTemporaryCheckout(root, tmpdir(), join(homedir(), "iris-rel"))) return;
  const dir = irisHome();
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "host-root.txt"), root, "utf8");
}

/** Set once the runtime is up: a restart request from the phone stops the host through this. */
let stopHost: (sig: NodeJS.Signals) => void = () => process.exit(0);

async function main(): Promise<void> {
  const log = createLogger();
  // An uncaught error or unhandled rejection is written to the local error log before the host exits, as before.
  installProcessErrorLog();
  // Models that ran out stay held until their quota resets, and that survives a restart.
  configureHoldFile(join(process.env.IRIS_HOME || join(homedir(), ".iris"), "quota-holds.json"));
  const daemon = new HostDaemon({ logger: log, keyStore: new FileKeyStore() });
  const rt = await startHostRuntime(daemon, {
    log: (line) => log.info("remote access", { line }),
    onRestartRequested: () => {
      log.info("restart requested by phone");
      scheduleHostRestart({
        pid: process.pid,
        cli: process.argv[1] ?? "",
        cwd: process.cwd(),
        stop: () => stopHost("SIGTERM"),
      });
    },
  });
  await publishPairCode(rt.fingerprint, rt.port).catch((e) =>
    log.info("pair-code publish skipped", { err: String(e) }),
  );
  await publishHostRoot().catch((e) => log.info("host-root publish skipped", { err: String(e) }));
  log.info("iris-host ready", {
    fingerprint: rt.fingerprint,
    wsUrl: rt.wsUrl,
    advertiseHost: rt.advertiseHost,
    port: rt.port,
  });
  // Human-readable pairing banner for first-run / ADB testing.
  console.log("");
  console.log("=== Iris host ===");
  console.log(`Pairing code:  ${rt.fingerprint}`);
  console.log(`LAN WebSocket: ${rt.wsUrl}`);
  console.log("Phone: open the Iris PWA, enter the pairing code.");
  console.log("Legs adapt to credits — Cursor preferred when it has remaining quota.");
  console.log("Ctrl+C to stop.");
  console.log("");

  // Benchmark freshness check: runs at startup and every hour. The job skips itself while the snapshot is under 24 hours
  // old, so a failed download is retried within the hour. Its path comes from this package, not the folder the host was
  // started in, and a failure is logged rather than dropped.
  const runBenchmarkCheck = () => {
    const child = spawn(process.execPath, [benchmarkRefreshScript()], {
      cwd: irisRepoRoot(),
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-2000);
    });
    child.on("error", (err) => console.error(`Benchmark refresh could not start: ${err.message}`));
    child.on("exit", (code) => {
      if (code) console.error(`Benchmark refresh failed (exit ${code}): ${stderr.trim()}`);
      if (aaTableIsStale()) {
        console.error(
          "The AA benchmark snapshot is over 36 hours old; the hourly check keeps retrying.",
        );
      }
    });
    child.unref();
  };
  runBenchmarkCheck();
  setInterval(runBenchmarkCheck, BENCHMARK_CHECK_INTERVAL_MS).unref();
  // The dials' readings stay current on the host's own timer, whether or not a window is polling it.
  startLegUsageRefresh();

  stopHost = (sig: NodeJS.Signals) => {
    void rt
      .closeRemote()
      .then(() => rt.relay.stop())
      .then(() => daemon.stop(sig))
      .then(() => process.exit(0));
  };
  process.on("SIGTERM", () => stopHost("SIGTERM"));
  process.on("SIGINT", () => stopHost("SIGINT"));
}

// --help prints the usage text and exits before main() starts the daemon, so it never binds a port or writes state.
if (wantsHelp(process.argv.slice(2))) {
  process.stdout.write(`${hostUsage()}\n`, () => process.exit(0));
} else {
  main().catch((err: unknown) => {
    console.error(JSON.stringify({ level: "error", msg: String(err) }));
    process.exit(1);
  });
}

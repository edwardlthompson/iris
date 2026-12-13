#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { HostDaemon } from "./daemon.js";
import { isTemporaryCheckout, scheduleHostRestart } from "./host-restart.js";
import { FileKeyStore } from "./keystore.js";
import { configureHoldFile } from "./credit-memory.js";
import { installProcessErrorLog } from "./error-log.js";
import { createLogger } from "./logger.js";
import { listTransportRungs, startHostRuntime } from "./runtime.js";

/** Publish code for phone auto-pair (`GET /pair-code.json` via serve-phone). */
async function publishPairCode(fingerprint: string, port: number): Promise<void> {
  const rungs = listTransportRungs(port);
  const payload = JSON.stringify({
    code: fingerprint,
    ws: rungs[0]?.ws ?? `ws://127.0.0.1:${port}`,
    rungs,
    ts: Date.now(),
  });
  const dir = join(homedir(), ".iris");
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
  const dir = join(homedir(), ".iris");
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

  // Daily 24h benchmark freshness check: runs at startup and every 24h if ladder-snapshot.json is > 24h old.
  const runBenchmarkCheck = () => {
    void import("node:child_process").then(({ spawn }) => {
      import("node:path").then(({ resolve }) => {
        const script = resolve(process.cwd(), "..", "..", "scripts", "refresh-benchmarks.mjs");
        const child = spawn(process.execPath, [script], {
          cwd: resolve(process.cwd(), "..", ".."),
          stdio: "ignore",
          windowsHide: true,
        });
        child.unref();
      });
    });
  };
  runBenchmarkCheck();
  setInterval(runBenchmarkCheck, 24 * 60 * 60 * 1000).unref();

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

main().catch((err: unknown) => {
  console.error(JSON.stringify({ level: "error", msg: String(err) }));
  process.exit(1);
});

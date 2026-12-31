import { existsSync } from "node:fs";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { LanDiscovery, RelayServer } from "@iris/relay-core";
import { createControlHandler, imageHostDir, sendToPhone } from "./control.js";
import { refreshHardwareCache } from "./image-hardware-cache.js";
import { defaultRunner, probeHardware } from "./image-hardware.js";
import { createReleaseDelivery } from "./release-delivery.js";
import { startReleaseWatch } from "./release-runtime.js";
import { createReleaseWatchSwitch } from "./release-watch-switch.js";
import { onRepoIdle, repoTurnBusy } from "./repo-turns.js";
import type { HostDaemon } from "./daemon.js";
import { pairedTokensByRecency } from "./devices.js";
import { createPairCodeFile } from "./pair-code-file.js";
import { createPairCodeStore, type PairCodeStore } from "./pair-code.js";
import { createRemoteAccess, type RemoteAccess } from "./remote-access.js";
import { createGistPublisher } from "./tunnel-publish.js";
import { startUiOtaServer } from "./ui-ota.js";

function isVirtualInterface(name: string): boolean {
  return /vethernet|wsl|hyper-v|docker|vmware|virtualbox|vbox/i.test(name);
}

export function lanIpv4(): string {
  const nets = networkInterfaces();
  for (const [iface, entries] of Object.entries(nets)) {
    if (isVirtualInterface(iface)) continue;
    for (const e of entries ?? []) {
      if (e.family === "IPv4" && !e.internal && isLanCandidate(e.address)) return e.address;
    }
  }
  return "127.0.0.1";
}

export type NetworkInterfaces = ReturnType<typeof networkInterfaces>;

export type TransportRung = {
  rung: "loopback" | "lan" | "cf-tunnel" | "custom-tunnel";
  ws: string;
};

export type RungOpts = {
  /** The interfaces to list. Unset: the machine's own. */
  interfaces?: NetworkInterfaces;
  /** The Cloudflare quick tunnel's WebSocket URL, while the tunnel is up. */
  tunnelUrl?: string | undefined;
};

/** 100.64.0.0/10 (RFC 6598): the range VPN overlays such as Tailscale use. Never a LAN rung. */
function isOverlayRange(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  return a === 100 && b !== undefined && b >= 64 && b <= 127;
}

/** 169.254.0.0/16 (RFC 3927): the self-assigned range a PC takes when no DHCP answers. A phone cannot reach it. */
function isLinkLocal(address: string): boolean {
  return address.startsWith("169.254.");
}

/** True for an address a phone on the same network can reach: not an overlay address and not link-local. */
export function isLanCandidate(address: string): boolean {
  return !isOverlayRange(address) && !isLinkLocal(address);
}

/**
 * The host's transport rungs: loopback (the USB reverse), each LAN address, the Cloudflare quick tunnel while it is up,
 * then IRIS_TUNNEL_WS when it is set. Overlay-range and link-local addresses are left out, so no unreachable rung is sent.
 */
export function listTransportRungs(
  port: number,
  env = process.env,
  opts: RungOpts = {},
): TransportRung[] {
  const rungs: TransportRung[] = [{ rung: "loopback", ws: `ws://127.0.0.1:${port}` }];
  for (const [iface, entries] of Object.entries(opts.interfaces ?? networkInterfaces())) {
    if (isVirtualInterface(iface)) continue;
    for (const e of entries ?? []) {
      if (e.family !== "IPv4" || e.internal || !isLanCandidate(e.address)) continue;
      const ws = `ws://${e.address}:${port}`;
      if (!rungs.some((r) => r.ws === ws)) rungs.push({ rung: "lan", ws });
    }
  }
  if (opts.tunnelUrl) rungs.push({ rung: "cf-tunnel", ws: opts.tunnelUrl });
  const custom = env.IRIS_TUNNEL_WS;
  if (custom && (custom.startsWith("ws://") || custom.startsWith("wss://"))) {
    rungs.push({ rung: "custom-tunnel", ws: custom });
  }
  return rungs;
}

export type HostRuntime = {
  relay: RelayServer;
  fingerprint: string;
  advertiseHost: string;
  port: number;
  wsUrl: string;
  /** Remote access, the opt-in Cloudflare quick tunnel. */
  remoteAccess: RemoteAccess;
  /** Stops the tunnel and waits until its address is withdrawn from the gist. Call before the host exits. */
  closeRemote: () => Promise<void>;
  /** The six-digit code a new phone gives. It changes on its own and after a phone uses it. */
  pairCodes: PairCodeStore;
};

/** Attach LAN WebSocket relay so phones can pair and talk to the host. */
export async function startHostRuntime(
  daemon: HostDaemon,
  opts?: {
    port?: number;
    bind?: string;
    log?: (line: string) => void;
    /** The phone asked for a restart. The caller stops this host and starts a new one. */
    onRestartRequested?: () => void;
  },
): Promise<HostRuntime> {
  await daemon.start();
  const fingerprint = daemon.pairing.hostFingerprint();
  const bind = opts?.bind ?? "0.0.0.0";
  const advertiseHost = lanIpv4();
  const listenPort = opts?.port ?? 7842;
  const home = process.env.IRIS_HOME || join(homedir(), ".iris");
  // The secret gist that holds each paired phone's sealed tunnel address. Only the tunnel's address writes to it.
  const publisher = createGistPublisher({
    stateFile: join(home, "tunnel-gist.json"),
    deviceTokens: () => pairedTokensByRecency(),
  });
  // Remote access is an opt-in Cloudflare quick tunnel to this port. It is off unless the saved choice says on.
  const remoteAccess = createRemoteAccess({
    stateFile: join(home, "remote-access.json"),
    port: listenPort,
    onAddress: (url) => {
      void publisher.publish(url).then((result) => {
        if (!result.ok && result.reason !== "no_devices") {
          opts?.log?.(`address not published: ${result.reason}`);
        }
      });
    },
    log: opts?.log,
  });
  // Stops the tunnel and waits until the address it had is withdrawn from the gist, before the host exits.
  const closeRemote = async () => {
    remoteAccess.close();
    await publisher.drain();
  };
  // Release celebrations wait here until a phone is paired and the repo has no turn running. At most five are kept.
  const releases = createReleaseDelivery({ cap: 5, busy: repoTurnBusy });
  onRepoIdle(() => releases.flush());
  // The handler answers a failed message with host_error itself, so the relay never sees a rejection.
  // The release watch is a Settings switch now: off unless the owner turns it on (row 52).
  const releaseWatch = createReleaseWatchSwitch({
    stateFile: join(home, "release-watch.json"),
    start: () =>
      startReleaseWatch({
        home,
        emit: (event, repoPath) => releases.add(event, repoPath),
        log: opts?.log,
      }),
    log: opts?.log,
  });

  // The six-digit code a new phone gives. It changes every ten minutes and when a phone uses it. Each change is written
  // to pair-code.json, which the PC's UI reads for its auto-pair, so the file never shows a code the host has replaced.
  const codeFile = createPairCodeFile({
    dir: home,
    port: listenPort,
    rungs: () => listTransportRungs(listenPort),
    log: opts?.log,
  });
  const pairCodes = createPairCodeStore({ onChange: (code) => codeFile.publish(code.value) });
  pairCodes.current();
  // A code past its time is replaced even when no phone asks, so the file is never left showing an old one.
  const codeTimer = setInterval(() => pairCodes.current(), 60_000);
  codeTimer.unref();

  const control = createControlHandler({
    pairing: daemon.pairing,
    fingerprint,
    // Read at pairing time, so IRIS_TUNNEL_WS and the tunnel as they are now reach the phone.
    rungs: () =>
      listTransportRungs(listenPort, process.env, {
        tunnelUrl: remoteAccess.tunnelUrl() ?? undefined,
      }),
    remoteAccess,
    releaseWatch,
    remotePublisher: publisher,
    onPhonePaired: (ws) => releases.attach(ws, (event) => sendToPhone(ws, event)),
    hostRestart: () => opts?.onRestartRequested?.(),
    pairCodes,
    // A new phone waits for the PC's Allow. The PC's own window is not asked.
    requireApproval: true,
  });
  const relay = new RelayServer({
    discovery: new LanDiscovery(),
    fingerprint,
    port: listenPort,
    host: bind,
    onOpen: control.open,
    onText: control,
    onBinary: control.binary,
  });
  await relay.start();
  // Start the live UI OTA server on :8787 (if free) so Desktop and USB-reversed Android load live www/.
  void startUiOtaServer(8787).catch(() => null);
  // The relay is listening now, so a tunnel that is saved as on can forward to it.
  remoteAccess.resume();
  if (!existsSync(join(home, "release-watch.json"))) {
    void releaseWatch.set(true);
  } else {
    releaseWatch.resume();
  }
  // The video memory probe is refreshed in the background, so the Images tab reads this start's card. Never waited on.
  void refreshHardwareCache(imageHostDir(undefined), () =>
    probeHardware({ run: defaultRunner }),
  ).catch(() => undefined);
  const port = relay.port;
  return {
    relay,
    fingerprint,
    advertiseHost,
    port,
    wsUrl: `ws://${advertiseHost}:${port}`,
    remoteAccess,
    closeRemote,
    pairCodes,
  };
}

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { startKeepAwake, type KeepAwake } from "./keep-awake.js";
import {
  startQuickTunnel,
  type QuickTunnel,
  type QuickTunnelOpts,
  type TunnelState,
} from "./tunnel.js";

/** Off; starting; on (the address is known); restarting; or cloudflared is not installed. */
export type RemoteState = "off" | "starting" | "on" | "restarting" | "not_installed";

export interface RemoteStatus {
  /** The saved choice: remote access is wanted. */
  enabled: boolean;
  state: RemoteState;
  /** The tunnel's WebSocket address while it is up, else null. */
  url: string | null;
  /** The PC is being kept awake for the tunnel. */
  awake: boolean;
  /** Why the state is what it is, for the phone to show. */
  detail: string | null;
}

export interface RemoteAccess {
  status(): RemoteStatus;
  /** The tunnel's WebSocket address while it is up, else null. */
  tunnelUrl(): string | null;
  /** Turns remote access on or off, saves the choice, and returns the new status. */
  set(enabled: boolean): RemoteStatus;
  /** Starts the tunnel when the saved choice is on. Call once the host is listening. */
  resume(): void;
  /** Stops the tunnel and releases the PC. The saved choice is kept for the next start. */
  close(): void;
}

export interface RemoteAccessOpts {
  /** The JSON file that holds the saved choice: {"enabled": boolean}. */
  stateFile: string;
  /** The host's port. The tunnel forwards to it. */
  port: number;
  startTunnel?: (opts: QuickTunnelOpts) => QuickTunnel;
  startAwake?: () => KeepAwake;
  /** Called when the address changes: the new WebSocket address, or null when it is withdrawn. */
  onAddress?: (url: string | null) => void;
  log?: ((line: string) => void) | undefined;
}

const REMOTE_STATE: Record<TunnelState, RemoteState> = {
  starting: "starting",
  up: "on",
  restarting: "restarting",
  not_installed: "not_installed",
  stopped: "off",
};

/** The saved choice. A missing or unreadable file means off. */
function readEnabled(file: string): boolean {
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as { enabled?: unknown }).enabled === true;
  } catch {
    return false;
  }
}

/** Saves the choice through a temporary file, so a crash never leaves a half-written file. */
function writeEnabled(file: string, enabled: boolean): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify({ enabled })}\n`, "utf8");
  renameSync(temp, file);
}

export function createRemoteAccess(opts: RemoteAccessOpts): RemoteAccess {
  const startTunnel = opts.startTunnel ?? startQuickTunnel;
  const startAwake = opts.startAwake ?? (() => startKeepAwake());
  let enabled = readEnabled(opts.stateFile);
  let state: RemoteState = "off";
  let detail: string | null = null;
  let url: string | null = null;
  let tunnel: QuickTunnel | null = null;
  let awake: KeepAwake | null = null;
  // Each start takes a number. A tunnel that was stopped cannot change the state of a later one.
  let generation = 0;

  function setUrl(next: string | null): void {
    if (next === url) return;
    url = next;
    opts.onAddress?.(next);
  }

  function startRunning(): void {
    if (tunnel) return;
    const mine = ++generation;
    awake = startAwake();
    state = "starting";
    detail = null;
    tunnel = startTunnel({
      port: opts.port,
      onUrl: (next) => {
        if (mine === generation) setUrl(next);
      },
      onState: (next, text) => {
        if (mine !== generation) return;
        state = REMOTE_STATE[next];
        detail = text ?? null;
        // Without cloudflared there is nothing to keep awake for.
        if (next === "not_installed") {
          awake?.stop();
          awake = null;
        }
      },
      log: opts.log,
    });
  }

  function stopRunning(): void {
    generation += 1;
    const running = tunnel;
    tunnel = null;
    running?.stop();
    awake?.stop();
    awake = null;
    state = "off";
    detail = null;
    setUrl(null);
  }

  function snapshot(): RemoteStatus {
    return {
      enabled,
      state: enabled ? state : "off",
      url,
      awake: awake?.active ?? false,
      detail,
    };
  }

  return {
    status: snapshot,
    tunnelUrl: () => url,
    set(next) {
      enabled = next;
      try {
        writeEnabled(opts.stateFile, next);
      } catch (err) {
        opts.log?.(`remote access: the choice was not saved (${String(err)})`);
      }
      if (next) {
        // A tunnel that gave up (cloudflared missing) is started again when the phone turns remote access on again.
        if (state === "not_installed") stopRunning();
        startRunning();
      } else {
        stopRunning();
      }
      return snapshot();
    },
    resume() {
      if (enabled) startRunning();
    },
    close: stopRunning,
  };
}

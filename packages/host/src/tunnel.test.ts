import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startQuickTunnel, type QuickTunnelOpts, type TunnelState } from "./tunnel.js";

/** A stand-in for the child process: its output is pushed by the test, its exit is raised by the test. */
class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  kill = vi.fn();
  say(line: string) {
    this.stderr.emit("data", Buffer.from(`${line}\n`, "utf8"));
  }
  exit(code = 1) {
    this.emit("exit", code, null);
  }
}

function harness() {
  const children: FakeChild[] = [];
  const spawn = vi.fn(() => {
    const child = new FakeChild();
    children.push(child);
    return child as never;
  });
  const urls: Array<string | null> = [];
  const states: TunnelState[] = [];
  const logs: string[] = [];
  const opts: QuickTunnelOpts = {
    port: 7842,
    binary: "cloudflared",
    spawn: spawn as never,
    onUrl: (url) => urls.push(url),
    onState: (state) => states.push(state),
    log: (line) => logs.push(line),
  };
  return { children, spawn, urls, states, logs, opts };
}

const UP_LINE = "2026-12-01T03:06:10Z INF |  https://quiet-river-example.trycloudflare.com  |";
const TUNNEL = "wss://quiet-river-example.trycloudflare.com";

describe("startQuickTunnel (Sprint 26, row 20)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs cloudflared against the host's port, with no auto-update and no shell", () => {
    const h = harness();
    startQuickTunnel(h.opts);
    expect(h.spawn).toHaveBeenCalledTimes(1);
    const [command, args, options] = h.spawn.mock.calls[0] as unknown as [string, string[], object];
    expect(command).toBe("cloudflared");
    expect(args).toEqual(["tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:7842"]);
    expect(options).toMatchObject({ windowsHide: true });
    expect((options as { shell?: boolean }).shell).toBeFalsy();
  });

  it("reports the address once it appears in the output, and stays up", () => {
    const h = harness();
    const tunnel = startQuickTunnel(h.opts);
    h.children[0]!.say(UP_LINE);
    h.children[0]!.say(UP_LINE);
    expect(h.urls).toEqual([TUNNEL]);
    expect(tunnel.url()).toBe(TUNNEL);
    expect(tunnel.state()).toBe("up");
  });

  it("withdraws the address when cloudflared exits, then restarts after one second", () => {
    const h = harness();
    startQuickTunnel(h.opts);
    h.children[0]!.say(UP_LINE);
    h.children[0]!.exit(1);
    expect(h.urls).toEqual([TUNNEL, null]);
    expect(h.spawn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(999);
    expect(h.spawn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(h.spawn).toHaveBeenCalledTimes(2);
  });

  it("backs off between restarts: 1 s, then 2 s, then 4 s", () => {
    const h = harness();
    startQuickTunnel(h.opts);
    h.children[0]!.exit(1);
    vi.advanceTimersByTime(1_000);
    h.children[1]!.exit(1);
    vi.advanceTimersByTime(1_999);
    expect(h.spawn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    h.children[2]!.exit(1);
    vi.advanceTimersByTime(3_999);
    expect(h.spawn).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1);
    expect(h.spawn).toHaveBeenCalledTimes(4);
  });

  it("caps the backoff at one minute", () => {
    const h = harness();
    startQuickTunnel({ ...h.opts, maxBackoffMs: 60_000 });
    for (let i = 0; i < 10; i++) {
      h.children[i]!.exit(1);
      vi.advanceTimersByTime(60_000);
    }
    const before = h.spawn.mock.calls.length;
    h.children[10]!.exit(1);
    vi.advanceTimersByTime(59_999);
    expect(h.spawn.mock.calls.length).toBe(before);
    vi.advanceTimersByTime(1);
    expect(h.spawn.mock.calls.length).toBe(before + 1);
  });

  it("notes a rate-limited attempt and keeps retrying", () => {
    const h = harness();
    const tunnel = startQuickTunnel(h.opts);
    h.children[0]!.say(
      "quick tunnel provisioning failed with status 429: [10000] Tunnelstore request failed",
    );
    expect(tunnel.url()).toBeNull();
    h.children[0]!.exit(1);
    vi.advanceTimersByTime(1_000);
    expect(h.spawn).toHaveBeenCalledTimes(2);
    expect(h.states.at(-1)).toBe("starting");
  });

  it("reports not_installed when the binary is missing, and does not retry", () => {
    const h = harness();
    const tunnel = startQuickTunnel(h.opts);
    const missing = Object.assign(new Error("spawn cloudflared ENOENT"), { code: "ENOENT" });
    h.children[0]!.emit("error", missing);
    expect(tunnel.state()).toBe("not_installed");
    vi.advanceTimersByTime(60_000);
    expect(h.spawn).toHaveBeenCalledTimes(1);
  });

  it("stop() kills the process, withdraws the address and cancels a pending restart", () => {
    const h = harness();
    const tunnel = startQuickTunnel(h.opts);
    h.children[0]!.say(UP_LINE);
    h.children[0]!.exit(1);
    tunnel.stop();
    expect(tunnel.state()).toBe("stopped");
    expect(tunnel.url()).toBeNull();
    expect(h.urls.at(-1)).toBeNull();
    vi.advanceTimersByTime(120_000);
    expect(h.spawn).toHaveBeenCalledTimes(1);
  });

  it("stop() on a running process kills it and does not restart", () => {
    const h = harness();
    const tunnel = startQuickTunnel(h.opts);
    tunnel.stop();
    expect(h.children[0]!.kill).toHaveBeenCalledTimes(1);
    h.children[0]!.exit(0);
    vi.advanceTimersByTime(60_000);
    expect(h.spawn).toHaveBeenCalledTimes(1);
  });
});

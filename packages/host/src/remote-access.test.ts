import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRemoteAccess, type RemoteAccessOpts } from "./remote-access.js";
import type { QuickTunnel, QuickTunnelOpts, TunnelState } from "./tunnel.js";

const TUNNEL = "wss://quiet-river-example.trycloudflare.com";

/** A fake tunnel: the test raises its address and state through the callbacks it was started with. */
function fakeTunnelFactory() {
  const started: QuickTunnelOpts[] = [];
  const tunnels: Array<{ stop: ReturnType<typeof vi.fn>; url: string | null }> = [];
  const startTunnel = (opts: QuickTunnelOpts): QuickTunnel => {
    started.push(opts);
    const record = { stop: vi.fn(), url: null as string | null };
    tunnels.push(record);
    return {
      stop: () => {
        record.stop();
        record.url = null;
        opts.onUrl(null);
      },
      state: () => "starting",
      url: () => record.url,
    };
  };
  return { started, tunnels, startTunnel };
}

function fakeAwake() {
  const stop = vi.fn();
  return { stop, handle: () => ({ active: true, stop }) };
}

describe("createRemoteAccess (Sprint 26, row 20)", () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "iris-remote-"));
    file = join(dir, "remote-access.json");
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  function make(extra: Partial<RemoteAccessOpts> = {}) {
    const tunnels = fakeTunnelFactory();
    const awake = fakeAwake();
    const addresses: Array<string | null> = [];
    const access = createRemoteAccess({
      stateFile: file,
      port: 7842,
      startTunnel: tunnels.startTunnel,
      startAwake: awake.handle,
      onAddress: (url) => addresses.push(url),
      ...extra,
    });
    return { access, tunnels, awake, addresses };
  }

  it("is off by default and starts nothing", () => {
    const { access, tunnels, awake } = make();
    expect(access.status()).toMatchObject({
      enabled: false,
      state: "off",
      url: null,
      awake: false,
    });
    expect(tunnels.started).toHaveLength(0);
    expect(awake.stop).not.toHaveBeenCalled();
  });

  it("turning it on starts the tunnel, keeps the PC awake, and saves the choice", async () => {
    const { access, tunnels } = make();
    const status = access.set(true);
    expect(status).toMatchObject({ enabled: true, state: "starting" });
    expect(tunnels.started).toHaveLength(1);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ enabled: true });
  });

  it("reports on and hands the address out once the tunnel is up", () => {
    const { access, tunnels, addresses } = make();
    access.set(true);
    tunnels.started[0]!.onUrl(TUNNEL);
    tunnels.started[0]!.onState("up", TUNNEL);
    expect(access.status()).toMatchObject({ state: "on", url: TUNNEL });
    expect(access.tunnelUrl()).toBe(TUNNEL);
    expect(addresses).toEqual([TUNNEL]);
  });

  it("turning it off stops the tunnel, releases the PC, withdraws the address, and saves the choice", async () => {
    const { access, tunnels, awake, addresses } = make();
    access.set(true);
    tunnels.started[0]!.onUrl(TUNNEL);
    const status = access.set(false);
    expect(status).toMatchObject({ enabled: false, state: "off", url: null, awake: false });
    expect(tunnels.tunnels[0]!.stop).toHaveBeenCalledTimes(1);
    expect(awake.stop).toHaveBeenCalledTimes(1);
    expect(addresses.at(-1)).toBeNull();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ enabled: false });
  });

  it("turning it on twice starts one tunnel", () => {
    const { access, tunnels } = make();
    access.set(true);
    access.set(true);
    expect(tunnels.started).toHaveLength(1);
  });

  it("resumes a saved choice when the host starts, and does nothing when there was none", async () => {
    const first = make();
    first.access.set(true);
    first.access.close();
    const again = make();
    again.access.resume();
    expect(again.tunnels.started).toHaveLength(1);
    expect(again.access.status().enabled).toBe(true);

    await writeFile(file, JSON.stringify({ enabled: false }), "utf8");
    const off = make();
    off.access.resume();
    expect(off.tunnels.started).toHaveLength(0);
  });

  it("close() stops the tunnel but keeps the saved choice for the next start", async () => {
    const { access, tunnels } = make();
    access.set(true);
    access.close();
    expect(tunnels.tunnels[0]!.stop).toHaveBeenCalledTimes(1);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ enabled: true });
  });

  it("shows a missing cloudflared as its own state", () => {
    const { access, tunnels } = make();
    access.set(true);
    tunnels.started[0]!.onState("not_installed" satisfies TunnelState, "cloudflared was not found");
    expect(access.status()).toMatchObject({ state: "not_installed", enabled: true });
  });

  it("shows a restart while the tunnel recovers", () => {
    const { access, tunnels } = make();
    access.set(true);
    tunnels.started[0]!.onState("restarting", "retry in 2 s");
    expect(access.status()).toMatchObject({ state: "restarting", detail: "retry in 2 s" });
  });
});

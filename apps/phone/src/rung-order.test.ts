import { describe, expect, it } from "vitest";
import { isTunnelRung, rungLabel, rungOrder } from "../www/rung-order.js";

const lan = { rung: "lan", ws: "ws://10.0.0.7:7842" };
const cf = { rung: "cf-tunnel", ws: "wss://quiet-river.trycloudflare.com" };
const custom = { rung: "custom-tunnel", ws: "wss://example.test/iris" };
const loop = { rung: "loopback", ws: "ws://127.0.0.1:7842" };

describe("rungOrder (Sprint 26, row 19)", () => {
  it("orders LAN first, then the tunnels, then loopback", () => {
    expect(rungOrder([loop, custom, cf, lan]).map((r) => r.ws)).toEqual([
      "ws://10.0.0.7:7842",
      "wss://quiet-river.trycloudflare.com",
      "wss://example.test/iris",
      "ws://127.0.0.1:7842",
    ]);
  });

  it("drops loopback for a remote walk, which must not depend on a USB cable", () => {
    expect(rungOrder([loop, cf, lan], { loopback: false })).toEqual([lan, cf]);
  });

  it("never uses a 172.31.* address", () => {
    const wsl = { rung: "lan", ws: "ws://172.31.128.1:7842" };
    expect(rungOrder([wsl, lan])).toEqual([lan]);
  });

  it("treats a rung from an older host, labelled tunnel, as a tunnel", () => {
    const old = { rung: "tunnel", ws: "ws://example.test/old" };
    expect(rungOrder([old, lan])).toEqual([lan, old]);
  });

  it("treats a former Tailscale rung as an ordinary LAN address", () => {
    const former = { rung: "tailscale", ws: "ws://100.66.68.97:7842" };
    expect(rungOrder([cf, former, lan]).map((r) => r.ws)).toEqual([
      "ws://100.66.68.97:7842",
      "ws://10.0.0.7:7842",
      "wss://quiet-river.trycloudflare.com",
    ]);
  });
});

describe("isTunnelRung and rungLabel", () => {
  it("knows the tunnel rungs by name or by a wss:// address", () => {
    expect(isTunnelRung(cf)).toBe(true);
    expect(isTunnelRung(custom)).toBe(true);
    expect(isTunnelRung({ rung: "lan", ws: "wss://a.example/x" })).toBe(true);
    expect(isTunnelRung(lan)).toBe(false);
    expect(isTunnelRung(loop)).toBe(false);
  });

  it("labels the path the socket takes", () => {
    expect(rungLabel(loop)).toBe("adb");
    expect(rungLabel(cf)).toBe("tunnel");
    expect(rungLabel(lan)).toBe("lan");
  });
});

import { describe, expect, it } from "vitest";
import { listTransportRungs, type NetworkInterfaces } from "./runtime.js";

/** One interface with the given IPv4 addresses, as os.networkInterfaces() reports them. */
function nics(...addresses: string[]): NetworkInterfaces {
  return {
    "Wi-Fi": addresses.map((address) => ({ family: "IPv4", address, internal: false }) as never),
  } as NetworkInterfaces;
}

describe("listTransportRungs (Sprint 26, row 19)", () => {
  it("lists loopback first, then the LAN addresses, then the Cloudflare tunnel, then the custom tunnel", () => {
    const rungs = listTransportRungs(
      7842,
      { IRIS_TUNNEL_WS: "wss://example.test/iris" },
      { interfaces: nics("192.168.1.20"), tunnelUrl: "wss://quiet-river.trycloudflare.com" },
    );
    expect(rungs).toEqual([
      { rung: "loopback", ws: "ws://127.0.0.1:7842" },
      { rung: "lan", ws: "ws://192.168.1.20:7842" },
      { rung: "cf-tunnel", ws: "wss://quiet-river.trycloudflare.com" },
      { rung: "custom-tunnel", ws: "wss://example.test/iris" },
    ]);
  });

  it("never lists a Tailscale-range address (100.64.0.0/10) as a rung", () => {
    const rungs = listTransportRungs(7842, {}, { interfaces: nics("100.66.68.97", "10.0.0.7") });
    expect(rungs.map((r) => r.ws)).toEqual(["ws://127.0.0.1:7842", "ws://10.0.0.7:7842"]);
  });

  it("never lists a link-local address (169.254.0.0/16) as a rung", () => {
    const rungs = listTransportRungs(7842, {}, { interfaces: nics("169.254.10.2", "10.0.0.7") });
    expect(rungs.map((r) => r.ws)).toEqual(["ws://127.0.0.1:7842", "ws://10.0.0.7:7842"]);
  });

  it("omits the tunnel rungs when no tunnel is up or configured", () => {
    const rungs = listTransportRungs(7842, {}, { interfaces: nics("10.0.0.7") });
    expect(rungs.map((r) => r.rung)).toEqual(["loopback", "lan"]);
  });

  it("ignores an IRIS_TUNNEL_WS that is not a WebSocket URL", () => {
    const rungs = listTransportRungs(
      7842,
      { IRIS_TUNNEL_WS: "https://nope.example" },
      { interfaces: nics() },
    );
    expect(rungs.some((r) => r.rung === "custom-tunnel")).toBe(false);
  });
});

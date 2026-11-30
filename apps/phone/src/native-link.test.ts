import { describe, expect, it } from "vitest";
import { nativeUrls, pairedRungs } from "../www/native-link.js";

describe("pairedRungs", () => {
  it("returns the host's rungs when the paired message carries them", () => {
    const rungs = [
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "tunnel", ws: "wss://a.example/x" },
    ];
    expect(pairedRungs({ type: "paired", rungs })).toEqual(rungs);
  });

  it("returns null when there is no usable list, so the saved ladder is kept", () => {
    expect(pairedRungs({ type: "paired" })).toBeNull();
    expect(pairedRungs({ type: "paired", rungs: [] })).toBeNull();
    expect(pairedRungs({ type: "paired", rungs: [{ ws: "http://nope" }, null] })).toBeNull();
  });
});

describe("nativeUrls", () => {
  it("tries Tailscale first, then the tunnel, then LAN, then loopback", () => {
    const urls = nativeUrls([
      { rung: "lan", ws: "ws://127.0.0.1:7842" },
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "tunnel", ws: "wss://a.example/x" },
      { rung: "tailscale", ws: "ws://100.66.68.97:7842" },
    ]);
    expect(urls).toEqual([
      "ws://100.66.68.97:7842",
      "wss://a.example/x",
      "ws://10.0.0.7:7842",
      "ws://127.0.0.1:7842",
    ]);
  });

  it("orders tunnel, then LAN, then loopback, and drops 172.31.*", () => {
    const urls = nativeUrls([
      { rung: "lan", ws: "ws://127.0.0.1:7842" },
      { rung: "lan", ws: "ws://172.31.128.1:7842" },
      { rung: "lan", ws: "ws://10.0.0.7:7842" },
      { rung: "tunnel", ws: "wss://a.example/x" },
    ]);
    expect(urls).toEqual(["wss://a.example/x", "ws://10.0.0.7:7842", "ws://127.0.0.1:7842"]);
  });
});

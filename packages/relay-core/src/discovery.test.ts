import { describe, expect, it } from "vitest";
import { LanDiscovery, MemoryDiscovery } from "./discovery.js";

describe("LanDiscovery (D-002)", () => {
  // Both peers share one port and unicast to 127.0.0.1. On Linux, unicast to a port that two sockets
  // share reaches only one of them, so this runs on Windows only.
  it.runIf(process.platform === "win32")(
    "exchanges advertisements over real UDP loopback sockets",
    async () => {
      const port = 47900 + Math.floor(Math.random() * 500);
      const peerA = new LanDiscovery({
        port,
        multicastAddr: "127.0.0.1",
        targetAddr: "127.0.0.1",
        allowTestSocket: true,
      });
      const peerB = new LanDiscovery({
        port,
        multicastAddr: "127.0.0.1",
        targetAddr: "127.0.0.1",
        allowTestSocket: true,
      });
      try {
        await peerB.advertise({
          name: "Iris-B",
          host: "127.0.0.2",
          port: 8788,
          fingerprint: "fp-b",
        });
        await peerA.advertise({
          name: "Iris-A",
          host: "127.0.0.1",
          port: 8787,
          fingerprint: "fp-a",
        });
        await new Promise((r) => setTimeout(r, 150));
        const seenByB = await peerB.browse();
        expect(seenByB.some((a) => a.fingerprint === "fp-a")).toBe(true);
      } finally {
        await peerA.stop();
        await peerB.stop();
      }
    },
  );

  it("supports MemoryDiscovery fallback cleanly", async () => {
    const mem = new MemoryDiscovery();
    await mem.advertise({ name: "M", host: "127.0.0.1", port: 8787, fingerprint: "fp-m" });
    expect((await mem.browse()).length).toBe(1);
    await mem.stop();
    expect((await mem.browse()).length).toBe(0);
  });
});

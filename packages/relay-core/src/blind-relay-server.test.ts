import { describe, expect, it } from "vitest";
import { startBlindRelayServer } from "./blind-relay-server.js";

describe("startBlindRelayServer (INSP-05)", () => {
  it("forwards opaque ciphertext frames without holding decryption keys and rejects bad tokens", async () => {
    const relay = await startBlindRelayServer({ pairingToken: "tok-123" });
    try {
      const bad = await fetch(`${relay.url}/frame`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-relay-token": "wrong" },
        body: JSON.stringify({ channelId: "c1", sender: "host", ciphertext: "abc" }),
      });
      expect(bad.status).toBe(401);
      const ok = await fetch(`${relay.url}/frame`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-relay-token": "tok-123" },
        body: JSON.stringify({ channelId: "c1", sender: "host", ciphertext: "opaque-b64" }),
      });
      expect(ok.status).toBe(200);
      const poll = (await (
        await fetch(`${relay.url}/poll?channelId=c1&role=phone`, {
          headers: { "x-relay-token": "tok-123" },
        })
      ).json()) as { frames: Array<{ ciphertext: string }> };
      expect(poll.frames[0]?.ciphertext).toBe("opaque-b64");
    } finally {
      await relay.close();
    }
  });
});

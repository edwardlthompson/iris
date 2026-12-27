import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createBlindRelay, type SealedFrame } from "./blind-relay.js";

function seal(key: Buffer, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

function open(key: Buffer, ciphertext: string): string {
  const raw = Buffer.from(ciphertext, "base64");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const enc = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

describe("blind relay clean-room implementation (S93-05)", () => {
  it("preserves the pairing token across relay stop/restart and token-file reload", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-relay-"));
    try {
      const tokenFile = join(dir, "relay.token");
      const first = createBlindRelay({ tokenFile });
      const tok = first.pairingToken();
      first.stop();
      expect(
        first.forward(tok, { channelId: "c", frameId: "1", sender: "host", ciphertext: "x" }),
      ).toEqual({ ok: false, reason: "stopped" });
      const restarted = first.restart();
      expect(restarted.pairingToken).toBe(tok);
      expect(restarted.restarts).toBe(1);

      const reloaded = createBlindRelay({ tokenFile });
      expect(reloaded.pairingToken()).toBe(tok);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("forwards sealed AES-256-GCM frames verbatim without holding the key", () => {
    const key = randomBytes(32);
    const relay = createBlindRelay();
    const received: SealedFrame[] = [];
    relay.subscribe("sess-1", "phone", (f) => received.push(f));

    const ciphertext = seal(key, "secret prompt payload");
    expect(ciphertext).not.toContain("secret prompt payload");

    const res = relay.forward(relay.pairingToken(), {
      channelId: "sess-1",
      frameId: "f-1",
      sender: "host",
      ciphertext,
    });
    expect(res).toEqual({ ok: true, delivered: 1 });
    expect(received).toHaveLength(1);
    expect(received[0]?.ciphertext).toBe(ciphertext);
    expect(open(key, received[0]!.ciphertext)).toBe("secret prompt payload");
    expect(
      relay.forward("wrong-token", {
        channelId: "sess-1",
        frameId: "f-2",
        sender: "host",
        ciphertext,
      }),
    ).toEqual({ ok: false, reason: "invalid_token" });
  });
});

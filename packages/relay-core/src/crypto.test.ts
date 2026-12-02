import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { open, seal } from "./crypto.js";
import { openText, sealText } from "./frame.js";
import * as relayCore from "./index.js";

describe("@iris/relay-core sealed control messages", () => {
  const key = new Uint8Array(randomBytes(32));

  it("round-trips a control message", () => {
    expect(openText(key, sealText(key, '{"type":"status"}'))).toBe('{"type":"status"}');
  });

  it("keeps the plaintext off the wire, and uses a fresh nonce for every message", () => {
    const first = sealText(key, "PROMPT-MARKER-7f3a");
    const second = sealText(key, "PROMPT-MARKER-7f3a");
    expect(Buffer.from(first).toString("latin1")).not.toContain("PROMPT-MARKER-7f3a");
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
  });

  it("refuses a frame under another key, a changed byte, or a frame too short to hold a tag", () => {
    const sealed = sealText(key, "hello");
    expect(() => openText(new Uint8Array(randomBytes(32)), sealed)).toThrow();
    const changed = new Uint8Array(sealed);
    const last = changed.length - 1;
    changed[last] = changed[last]! ^ 0x01;
    expect(() => openText(key, changed)).toThrow();
    expect(() => openText(key, sealed.subarray(0, 20))).toThrow();
  });

  it("seals bytes with seal and opens them with open, as the control plane does", () => {
    const sealed = seal(key, new TextEncoder().encode("bytes"));
    expect(new TextDecoder().decode(open(key, sealed))).toBe("bytes");
  });

  it("no longer exports the shared-secret helper that was not a key derivation", () => {
    expect("sessionKeyFromShared" in relayCore).toBe(false);
  });
});

import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CRYPTO_CURVE_INVENTORY,
  createMlKem768Keypair,
  decapsulateMlKem768,
  encapsulateMlKem768,
  mixHybridSessionKey,
} from "./pq-hybrid.js";

function mlKemSupported(): boolean {
  try {
    createMlKem768Keypair();
    return true;
  } catch {
    return false;
  }
}

describe("pq-hybrid (ML-KEM-768 + SPAKE2+)", () => {
  it.skipIf(!mlKemSupported())(
    "encapsulates, decapsulates, and mixes a 32-byte hybrid session key",
    () => {
      const server = createMlKem768Keypair();
      const { ciphertextBase64, sharedKey: clientKem } = encapsulateMlKem768(
        server.publicKeyDerBase64,
      );
      const serverKem = decapsulateMlKem768(server.privateKey, ciphertextBase64);
      expect(Buffer.compare(Buffer.from(clientKem), Buffer.from(serverKem))).toBe(0);

      const spakeKey = new Uint8Array(randomBytes(32));
      const kClient = mixHybridSessionKey(spakeKey, clientKem);
      const kServer = mixHybridSessionKey(spakeKey, serverKem);
      expect(kClient.length).toBe(32);
      expect(Buffer.compare(Buffer.from(kClient), Buffer.from(kServer))).toBe(0);
      expect(Buffer.compare(Buffer.from(kClient), Buffer.from(spakeKey))).not.toBe(0);
    },
  );

  it("lists every 256-bit curve and PQ primitive Iris uses", () => {
    const text = JSON.stringify(CRYPTO_CURVE_INVENTORY);
    expect(text).toContain("X25519");
    expect(text).toContain("Edwards25519");
    expect(text).toContain("ML-KEM-768");
  });
});

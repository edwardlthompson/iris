import * as nodeCrypto from "node:crypto";
import type { KeyObject } from "node:crypto";

type KemModule = {
  generateKeyPairSync: (type: "ml-kem-768") => { publicKey: KeyObject; privateKey: KeyObject };
  encapsulate: (pub: KeyObject) => { sharedKey: Buffer; ciphertext: Buffer };
  decapsulate: (priv: KeyObject, ct: Buffer) => Buffer;
};
const kemCrypto = nodeCrypto as unknown as KemModule;

export const CRYPTO_CURVE_INVENTORY = [
  { name: "SPAKE2+ (ed25519)", curve: "Edwards25519", role: "6-digit pairing key agreement" },
  { name: "Host keypair", curve: "Curve25519 (X25519)", role: "Host identity & key exchange" },
  {
    name: "Sealed channel",
    curve: "XSalsa20-Poly1305",
    role: "Authenticated control-plane cipher",
  },
  { name: "Post-quantum KEM", curve: "ML-KEM-768 (FIPS 203)", role: "Hybrid session-key mixing" },
] as const;

export function createMlKem768Keypair(): { publicKeyDerBase64: string; privateKey: KeyObject } {
  const { publicKey, privateKey } = kemCrypto.generateKeyPairSync("ml-kem-768");
  const spki = publicKey.export({ format: "der", type: "spki" });
  return { publicKeyDerBase64: Buffer.from(spki).toString("base64"), privateKey };
}

export function encapsulateMlKem768(publicKeyDerBase64: string): {
  ciphertextBase64: string;
  sharedKey: Uint8Array;
} {
  const pub = nodeCrypto.createPublicKey({
    key: Buffer.from(publicKeyDerBase64, "base64"),
    format: "der",
    type: "spki",
  });
  const { sharedKey, ciphertext } = kemCrypto.encapsulate(pub);
  return {
    ciphertextBase64: Buffer.from(ciphertext).toString("base64"),
    sharedKey: new Uint8Array(sharedKey),
  };
}

export function decapsulateMlKem768(
  privateKey: KeyObject | Buffer | string,
  ciphertextBase64: string,
): Uint8Array {
  const keyObj =
    typeof privateKey === "string" || Buffer.isBuffer(privateKey)
      ? nodeCrypto.createPrivateKey({
          key: typeof privateKey === "string" ? Buffer.from(privateKey, "base64") : privateKey,
          format: "der",
          type: "pkcs8",
        })
      : privateKey;
  const shared = kemCrypto.decapsulate(keyObj, Buffer.from(ciphertextBase64, "base64"));
  return new Uint8Array(shared);
}

/** Mixes a 32-byte ML-KEM-768 shared secret into the 32-byte SPAKE2+ session key via HKDF-SHA256. */
export function mixHybridSessionKey(
  spakeSessionKey: Uint8Array,
  mlKemSharedSecret: Uint8Array,
): Uint8Array {
  if (spakeSessionKey.length !== 32) throw new Error("SPAKE2+ session key must be 32 bytes.");
  if (mlKemSharedSecret.length !== 32) throw new Error("ML-KEM shared secret must be 32 bytes.");
  const ikm = Buffer.concat([Buffer.from(spakeSessionKey), Buffer.from(mlKemSharedSecret)]);
  const derived = nodeCrypto.hkdfSync(
    "sha256",
    ikm,
    Buffer.from("iris-hybrid-salt"),
    Buffer.from("iris-hybrid-spake2-mlkem768-v1"),
    32,
  );
  return new Uint8Array(derived);
}

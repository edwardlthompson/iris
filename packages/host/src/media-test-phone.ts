import { generateKeyPairSync } from "node:crypto";
import { mediaKeyId, type MediaRecipient } from "./media-seal.js";

/** A stand-in for a paired phone in tests: its key pair, and the record the host keeps for its public key. */
export type TestPhone = { privateKey: Buffer; publicKey: Buffer; record: MediaRecipient };

export function testPhone(): TestPhone {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const priv = Buffer.from((privateKey.export({ format: "jwk" }) as { d: string }).d, "base64url");
  const pub = Buffer.from((publicKey.export({ format: "jwk" }) as { x: string }).x, "base64url");
  return {
    privateKey: priv,
    publicKey: pub,
    record: { kid: mediaKeyId(pub), publicKey: pub.toString("base64") },
  };
}

/**
 * The media option for a test that keeps pictures: one paired phone, whose key the host knows and which can open them.
 * Spread `options` into createImageService, and pass `recipients` to ImageStore.
 */
export function testMedia(): {
  phone: TestPhone;
  recipients: () => Promise<MediaRecipient[]>;
  options: { mediaRecipients: () => Promise<MediaRecipient[]> };
} {
  const phone = testPhone();
  const recipients = async () => [phone.record];
  return { phone, recipients, options: { mediaRecipients: recipients } };
}

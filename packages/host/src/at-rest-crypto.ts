import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { protectWithNativeOs, unprotectWithNativeOs } from "./os-keychain-backend.js";

function masterKeyPath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "master.key");
}

function getMasterKey(): Buffer {
  const path = masterKeyPath();
  if (existsSync(path)) {
    const stored = readFileSync(path, "utf8").trim();
    const unsealed = unprotectWithNativeOs(stored) ?? stored;
    if (/^[0-9a-f]{64}$/i.test(unsealed)) return Buffer.from(unsealed, "hex");
  }
  const key = randomBytes(32);
  const hex = key.toString("hex");
  const sealed = protectWithNativeOs(hex, "master-key") ?? hex;
  writeFileSync(path, sealed + "\n", { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    /* ignore on Windows */
  }
  return key;
}

/** Encrypt sensitive JSON/text at rest using AES-256-GCM with the PC's local master key. */
export function encryptAtRest(plaintext: string): string {
  const key = getMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `iris-enc-v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

/** Decrypt a payload produced by `encryptAtRest`. Plaintext inputs pass through unchanged. */
export function decryptAtRest(payload: string): string {
  if (!payload.startsWith("iris-enc-v1:")) return payload;
  const parts = payload.split(":");
  if (parts.length !== 4) throw new Error("Invalid encrypted payload");
  const key = getMasterKey();
  const iv = Buffer.from(parts[1]!, "base64");
  const tag = Buffer.from(parts[2]!, "base64");
  const data = Buffer.from(parts[3]!, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Derive a deterministic key when a user passphrase is supplied. */
export function derivePassphraseKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, 32);
}

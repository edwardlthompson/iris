import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { decryptAtRest, encryptAtRest } from "./at-rest-crypto.js";
import {
  detectOsKeychainBackend,
  protectWithNativeOs,
  unprotectWithNativeOs,
} from "./os-keychain-backend.js";

export { detectOsKeychainBackend };

function irisHome(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Protect a secret via OS keychain/DPAPI/libsecret when available, falling back to AES-256-GCM at rest (D-012). */
export function protectSecretOs(plaintext: string, label = "iris-secret"): string {
  return protectWithNativeOs(plaintext, label) ?? encryptAtRest(plaintext);
}

/** Unprotect a secret stored via `protectSecretOs` or legacy `encryptAtRest` (D-012). */
export function unprotectSecretOs(payload: string): string {
  return unprotectWithNativeOs(payload) ?? decryptAtRest(payload);
}

function legKeysFile(): string {
  return join(irisHome(), "leg-keys.enc.json");
}

/** Store provider API keys encrypted on disk instead of exposing them on Windows `setx` args (D-013, X-022). */
export function saveEncryptedLegKey(envVar: string, apiKey: string): void {
  const keys = loadEncryptedLegKeys();
  keys[envVar] = apiKey;
  writeEncryptedLegKeys(keys);
}

export function deleteEncryptedLegKey(envVar: string): void {
  const keys = loadEncryptedLegKeys();
  if (!(envVar in keys)) return;
  delete keys[envVar];
  writeEncryptedLegKeys(keys);
}

function writeEncryptedLegKeys(keys: Record<string, string>): void {
  const fp = legKeysFile();
  const payload = protectSecretOs(JSON.stringify(keys));
  writeFileSync(fp, JSON.stringify({ v: 1, data: payload }, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  try {
    chmodSync(fp, 0o600);
  } catch {
    /* ignore on Windows */
  }
}

export function loadEncryptedLegKeys(): Record<string, string> {
  const fp = legKeysFile();
  if (!existsSync(fp)) return {};
  try {
    const env = JSON.parse(readFileSync(fp, "utf8")) as { data?: string };
    if (!env?.data) return {};
    const parsed = JSON.parse(unprotectSecretOs(env.data)) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

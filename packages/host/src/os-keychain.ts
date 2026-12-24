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
  const keys = legKeysForWrite();
  keys[envVar] = apiKey;
  writeEncryptedLegKeys(keys);
}

export function deleteEncryptedLegKey(envVar: string): void {
  const keys = legKeysForWrite();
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

/** Rule R-18: the saved leg keys. Throws when the file exists and cannot be read. A missing file holds no keys. */
function readLegKeysStrict(): Record<string, string> {
  const fp = legKeysFile();
  if (!existsSync(fp)) return {};
  const env = JSON.parse(readFileSync(fp, "utf8")) as { data?: string };
  if (!env?.data) throw new Error("the file holds no data");
  const parsed = JSON.parse(unprotectSecretOs(env.data)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("the saved keys are not an object");
  }
  return parsed as Record<string, string>;
}

/**
 * Reads for the host's own use. An unreadable file is logged and treated as empty, and it is left in place: a save
 * refuses to write over it (legKeysForWrite).
 */
export function loadEncryptedLegKeys(): Record<string, string> {
  try {
    return readLegKeysStrict();
  } catch (err) {
    console.error(
      `[iris] saved leg keys could not be read: ${messageOf(err)}. They are left in place and not written over.`,
    );
    return {};
  }
}

/** Reads before a save or delete: an unreadable file stops the write, so no other key is erased. */
function legKeysForWrite(): Record<string, string> {
  try {
    return readLegKeysStrict();
  } catch (err) {
    throw new Error(
      `The saved leg keys cannot be read (${messageOf(err)}), so nothing was written. Move ${legKeysFile()} aside by hand, then save again.`,
    );
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { protectWithNativeOs, unprotectWithNativeOs } from "../os-keychain-backend.js";

export type SecretFields = { username?: string; password?: string; token?: string };

function secretsDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-secrets");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function masterKey(): Buffer {
  const keyFile = join(secretsDir(), ".key");
  if (existsSync(keyFile)) {
    // Rule R-18: a key file that exists is never replaced. A new key would make every saved login unreadable.
    const stored = readFileSync(keyFile, "utf8").trim();
    const unsealed = unprotectWithNativeOs(stored) ?? stored;
    const raw = Buffer.from(unsealed, "hex");
    if (raw.length !== 32) {
      throw new Error(
        `The key for saved bot logins (${keyFile}) cannot be read, so it was not replaced and nothing was saved. Restore that file, or move it aside by hand to start a new key.`,
      );
    }
    return raw;
  }
  const key = randomBytes(32);
  const hex = key.toString("hex");
  writeFileSync(keyFile, protectWithNativeOs(hex, "bot-secrets-key") ?? hex, {
    encoding: "utf8",
    mode: 0o600,
  });
  return key;
}

function storePath(botId: string): string {
  return join(secretsDir(), `${botId.replace(/[^A-Za-z0-9_-]/g, "_")}.enc`);
}

function normalizeOrigin(urlOrOrigin: string): string {
  try {
    return new URL(urlOrOrigin).origin.toLowerCase();
  } catch {
    return String(urlOrOrigin || "")
      .trim()
      .toLowerCase();
  }
}

/** Rule R-18: the bot's saved logins. Throws when the file exists and cannot be read. A missing file is empty. */
function readStoreStrict(botId: string): Record<string, SecretFields> {
  const file = storePath(botId);
  if (!existsSync(file)) return {};
  const [ivHex, tagHex, dataHex] = readFileSync(file, "utf8").trim().split(":");
  if (!ivHex || !tagHex || !dataHex) throw new Error("the file is not in the expected format");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
  const parsed = JSON.parse(plain) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("the saved logins are not an object");
  }
  return parsed as Record<string, SecretFields>;
}

/** Reads for listing and lookup. An unreadable store is logged and treated as empty, and it is not written over. */
function readStore(botId: string): Record<string, SecretFields> {
  try {
    return readStoreStrict(botId);
  } catch (err) {
    console.error(`[iris] saved logins for bot ${botId} could not be read: ${messageOf(err)}`);
    return {};
  }
}

/** Reads before a save or delete. An unreadable store stops the write, so no other login is erased. */
function readStoreForWrite(botId: string): Record<string, SecretFields> {
  try {
    return readStoreStrict(botId);
  } catch (err) {
    throw new Error(
      `The saved logins for this bot cannot be read (${messageOf(err)}), so nothing was written. Move ${storePath(botId)} aside by hand, then save again.`,
    );
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function writeStore(botId: string, data: Record<string, SecretFields>): void {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  writeFileSync(
    storePath(botId),
    `${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`,
    { encoding: "utf8", mode: 0o600 },
  );
}

/** Stores encrypted credentials for a bot + origin. Models never receive secret values. */
export function saveBotSecret(botId: string, origin: string, fields: SecretFields): string[] {
  const key = normalizeOrigin(origin);
  if (!key) throw new Error("Valid origin required.");
  const store = readStoreForWrite(botId);
  store[key] = { ...(store[key] || {}), ...fields };
  writeStore(botId, store);
  return Object.keys(store[key] || {});
}

/** Lists origins and field names saved for a bot (never values). */
export function listBotSecretOrigins(
  botId: string,
): Array<{ origin: string; fields: Array<keyof SecretFields> }> {
  const store = readStore(botId);
  return Object.entries(store).map(([origin, f]) => ({
    origin,
    fields: (Object.keys(f) as Array<keyof SecretFields>).filter((k) => Boolean(f[k])),
  }));
}

/** Host-only lookup for Playwright fill; never expose return value to model prompts. */
export function resolveSecretForOrigin(
  botId: string,
  urlOrOrigin: string,
  field: keyof SecretFields,
): string | null {
  const store = readStore(botId);
  const entry = store[normalizeOrigin(urlOrOrigin)];
  return entry?.[field] ?? null;
}

export function deleteBotSecret(botId: string, origin: string): boolean {
  const key = normalizeOrigin(origin);
  const store = readStoreForWrite(botId);
  if (!(key in store)) return false;
  delete store[key];
  writeStore(botId, store);
  return true;
}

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
    const stored = readFileSync(keyFile, "utf8").trim();
    const unsealed = unprotectWithNativeOs(stored) ?? stored;
    const raw = Buffer.from(unsealed, "hex");
    if (raw.length === 32) return raw;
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

function readStore(botId: string): Record<string, SecretFields> {
  const file = storePath(botId);
  if (!existsSync(file)) return {};
  try {
    const [ivHex, tagHex, dataHex] = readFileSync(file, "utf8").trim().split(":");
    if (!ivHex || !tagHex || !dataHex) return {};
    const decipher = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plain) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, SecretFields>)
      : {};
  } catch {
    return {};
  }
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
  const store = readStore(botId);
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
  const store = readStore(botId);
  if (!(key in store)) return false;
  delete store[key];
  writeStore(botId, store);
  return true;
}

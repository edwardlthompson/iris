import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { decryptAtRest, derivePassphraseKey, encryptAtRest } from "./at-rest-crypto.js";

// unrestricted.key is the legacy key for old unrestricted pictures: it is never exported, like the other keys.
const EXCLUDE_NAMES = new Set([
  "master.key",
  "profile-key.bin",
  ".key",
  "host-keys",
  "unrestricted.key",
]);

export interface EncryptedBackupArchive {
  format: "iris-backup.v1";
  createdAt: string;
  sha256: string;
  fileCount: number;
  salt?: string;
  encrypted: string;
}

function collectFiles(root: string, dir: string, out: Record<string, string>): void {
  if (!existsSync(dir)) return;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE_NAMES.has(ent.name) || ent.name.endsWith(".tmp")) continue;
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      if (["media-frames", "audio-clips", "sandbox-sessions", "node_modules"].includes(ent.name))
        continue;
      collectFiles(root, full, out);
    } else if (ent.isFile()) {
      try {
        if (statSync(full).size > 2 * 1024 * 1024) continue;
        const rel = relative(root, full).replace(/\\/g, "/");
        out[rel] = readFileSync(full).toString("base64");
      } catch {
        /* skip unreadable file */
      }
    }
  }
}

/** Create an encrypted backup archive of ~/.iris/ excluding raw master key files (D-024). */
export function createEncryptedBackup(opts?: {
  irisHome?: string;
  passphrase?: string;
}): EncryptedBackupArchive {
  const root = opts?.irisHome || process.env.IRIS_HOME || join(homedir(), ".iris");
  const files: Record<string, string> = {};
  collectFiles(root, root, files);
  const plain = JSON.stringify(files);
  const sha256 = createHash("sha256").update(plain).digest("hex");
  if (opts?.passphrase) {
    const salt = randomBytes(16);
    const key = derivePassphraseKey(opts.passphrase, salt);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      format: "iris-backup.v1",
      createdAt: new Date().toISOString(),
      sha256,
      fileCount: Object.keys(files).length,
      salt: salt.toString("base64"),
      encrypted: `pass-v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`,
    };
  }
  return {
    format: "iris-backup.v1",
    createdAt: new Date().toISOString(),
    sha256,
    fileCount: Object.keys(files).length,
    encrypted: encryptAtRest(plain),
  };
}

/** Verify integrity and restore an encrypted backup archive into `targetHome` (D-024). */
export function restoreEncryptedBackup(
  archive: EncryptedBackupArchive,
  targetHome: string,
  passphrase?: string,
): { ok: boolean; restored?: number; error?: string } {
  if (!archive || archive.format !== "iris-backup.v1" || !archive.encrypted) {
    return { ok: false, error: "Invalid backup archive format." };
  }
  let plain = "";
  try {
    if (archive.encrypted.startsWith("pass-v1:")) {
      if (!passphrase || !archive.salt) return { ok: false, error: "Passphrase required." };
      const [, ivB64, tagB64, dataB64] = archive.encrypted.split(":");
      const key = derivePassphraseKey(passphrase, Buffer.from(archive.salt, "base64"));
      const dec = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64!, "base64"));
      dec.setAuthTag(Buffer.from(tagB64!, "base64"));
      plain = Buffer.concat([dec.update(Buffer.from(dataB64!, "base64")), dec.final()]).toString(
        "utf8",
      );
    } else {
      plain = decryptAtRest(archive.encrypted);
    }
  } catch (err) {
    return {
      ok: false,
      error: `Decryption failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (createHash("sha256").update(plain).digest("hex") !== archive.sha256) {
    return { ok: false, error: "Backup checksum mismatch." };
  }
  const files = JSON.parse(plain) as Record<string, string>;
  let restored = 0;
  for (const [rel, b64] of Object.entries(files)) {
    if (rel.includes("..") || EXCLUDE_NAMES.has(rel)) continue;
    const dst = join(targetHome, rel);
    mkdirSync(dirname(dst), { recursive: true });
    writeFileSync(dst, Buffer.from(b64, "base64"));
    restored += 1;
  }
  return { ok: true, restored };
}

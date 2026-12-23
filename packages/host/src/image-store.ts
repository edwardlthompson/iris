import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ImageContentMode } from "@iris/protocol";
import { protectWithNativeOs, unprotectWithNativeOs } from "./os-keychain-backend.js";

/** The most one image may weigh over the control channel (decision IMG-5). Not measured on a device. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_KEEP_DAYS = 30;

export type ImageReceipt = {
  id: string;
  threadId: string;
  engineId: string;
  model: string | null;
  seed: number | null;
  width: number;
  height: number;
  steps: number | null;
  seconds: number;
  costUsd: number;
  prompt: string;
  sentPrompt: string;
  contentMode: ImageContentMode;
  createdAt: number;
};

const SAFE_ID = /^[A-Za-z0-9._-]+$/;
const ENC_MAGIC = Buffer.from("IRISE1"); // 6 bytes + 12-byte IV + 16-byte tag + ciphertext

function sealBytes(key: Buffer, plain: Uint8Array): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([ENC_MAGIC, iv, tag, enc]);
}

function openBytes(key: Buffer, blob: Buffer): Uint8Array {
  if (blob.length < 34 || !blob.subarray(0, 6).equals(ENC_MAGIC)) {
    throw new Error("corrupt encrypted image");
  }
  const iv = blob.subarray(6, 18);
  const tag = blob.subarray(18, 34);
  const enc = blob.subarray(34);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return new Uint8Array(Buffer.concat([decipher.update(enc), decipher.final()]));
}

/**
 * Full images stay on the host. Unrestricted images and their metadata are AES-256-GCM encrypted in an
 * isolated `unrestricted/` subfolder so no plaintext unrestricted image or prompt sits on disk.
 */
export class ImageStore {
  private readonly unrestrictedDir: string;
  private readonly keyPath: string;
  private cachedKey: Buffer | null = null;

  constructor(private readonly dir: string) {
    this.unrestrictedDir = path.join(dir, "unrestricted");
    this.keyPath = path.join(path.dirname(dir), "unrestricted.key");
  }

  private async key(): Promise<Buffer> {
    if (this.cachedKey) return this.cachedKey;
    try {
      const raw = await readFile(this.keyPath);
      const asText = raw.toString("utf8").trim();
      const unsealed = unprotectWithNativeOs(asText);
      if (unsealed && /^[0-9a-f]{64}$/i.test(unsealed)) {
        this.cachedKey = Buffer.from(unsealed, "hex");
        return this.cachedKey;
      }
      if (raw.length === 32) {
        this.cachedKey = raw;
        return raw;
      }
      // Refuse to silently overwrite a corrupt/unreadable key file — doing so would strand encrypted images (E-042).
      throw new Error(
        "unrestricted.key exists but is unreadable or corrupt; refusing to overwrite.",
      );
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
    }
    const generated = randomBytes(32);
    await mkdir(path.dirname(this.keyPath), { recursive: true });
    const sealed = protectWithNativeOs(generated.toString("hex"), "unrestricted-image-key");
    await writeFile(this.keyPath, sealed ? `${sealed}\n` : generated, { mode: 0o600 });
    await chmod(this.keyPath, 0o600).catch(() => undefined);
    this.cachedKey = generated;
    return generated;
  }

  private file(id: string, ext: string): string {
    if (!SAFE_ID.test(id)) throw new Error("bad image id");
    return path.join(this.dir, `${id}.${ext}`);
  }

  private encFile(id: string, ext: string): string {
    if (!SAFE_ID.test(id)) throw new Error("bad image id");
    return path.join(this.unrestrictedDir, `${id}.${ext}`);
  }

  async save(bytes: Uint8Array, receipt: ImageReceipt): Promise<void> {
    if (receipt.contentMode === "unrestricted") {
      await mkdir(this.unrestrictedDir, { recursive: true });
      const k = await this.key();
      await writeFile(this.encFile(receipt.id, "enc"), sealBytes(k, bytes));
      await writeFile(
        this.encFile(receipt.id, "meta.enc"),
        sealBytes(k, Buffer.from(JSON.stringify(receipt), "utf8")),
      );
      return;
    }
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.file(receipt.id, "png"), bytes);
    await writeFile(this.file(receipt.id, "json"), JSON.stringify(receipt), "utf8");
  }

  async receipt(id: string): Promise<ImageReceipt | null> {
    try {
      const encMeta = await readFile(this.encFile(id, "meta.enc"));
      const plain = openBytes(await this.key(), encMeta);
      return JSON.parse(Buffer.from(plain).toString("utf8")) as ImageReceipt;
    } catch {
      // Fall back to safe/legacy plaintext receipt.
    }
    try {
      return JSON.parse(await readFile(this.file(id, "json"), "utf8")) as ImageReceipt;
    } catch {
      return null;
    }
  }

  /** The image bytes (decrypted when unrestricted), or a reason it cannot be sent. */
  async read(id: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: string }> {
    let encPath: string;
    let file: string;
    try {
      encPath = this.encFile(id, "enc");
      file = this.file(id, "png");
    } catch {
      return { ok: false, reason: "Unknown image." };
    }
    const encInfo = await stat(encPath).catch(() => null);
    if (encInfo) {
      if (encInfo.size > MAX_IMAGE_BYTES + 64) {
        return { ok: false, reason: "That image is too large to send to the phone." };
      }
      try {
        return { ok: true, bytes: openBytes(await this.key(), await readFile(encPath)) };
      } catch {
        // The key may have been regenerated (e.g. key file missing → silent re-creation in key()).
        // This is permanent for that image. The phone shows the reason on the thumb and lets the user retry
        // (which will fail again with the same reason, so the user knows to generate it fresh).
        return {
          ok: false,
          reason: "Could not decrypt that private image (key changed or corrupted).",
        };
      }
    }
    const info = await stat(file).catch(() => null);
    if (!info) return { ok: false, reason: "That image is no longer on this computer." };
    if (info.size > MAX_IMAGE_BYTES) {
      return { ok: false, reason: "That image is too large to send to the phone." };
    }
    return { ok: true, bytes: new Uint8Array(await readFile(file)) };
  }

  /** Receipts for one thread, newest first. */
  async list(threadId: string): Promise<ImageReceipt[]> {
    const safeNames = await readdir(this.dir).catch(() => [] as string[]);
    const encNames = await readdir(this.unrestrictedDir).catch(() => [] as string[]);
    const ids = new Set<string>([
      ...safeNames.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -".json".length)),
      ...encNames
        .filter((n) => n.endsWith(".meta.enc"))
        .map((n) => n.slice(0, -".meta.enc".length)),
    ]);
    const all = await Promise.all([...ids].map((id) => this.receipt(id)));
    return all
      .flatMap((r) => (r && r.threadId === threadId ? [r] : []))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Deletes one image and its receipt (plain or encrypted). Returns false when the id is unknown or unsafe. */
  async remove(id: string): Promise<boolean> {
    let png: string;
    let json: string;
    let enc: string;
    let metaEnc: string;
    try {
      png = this.file(id, "png");
      json = this.file(id, "json");
      enc = this.encFile(id, "enc");
      metaEnc = this.encFile(id, "meta.enc");
    } catch {
      return false;
    }
    const had = (await this.receipt(id)) !== null;
    await rm(png, { force: true });
    await rm(json, { force: true });
    await rm(enc, { force: true });
    await rm(metaEnc, { force: true });
    return had;
  }

  /** Removes images older than the keep window. Returns how many were removed. */
  async prune(now: number, keepDays = IMAGE_KEEP_DAYS): Promise<number> {
    const safeNames = await readdir(this.dir).catch(() => [] as string[]);
    const encNames = await readdir(this.unrestrictedDir).catch(() => [] as string[]);
    const ids = new Set<string>([
      ...safeNames.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -".json".length)),
      ...encNames
        .filter((n) => n.endsWith(".meta.enc"))
        .map((n) => n.slice(0, -".meta.enc".length)),
    ]);
    let removed = 0;
    for (const id of ids) {
      const r = await this.receipt(id);
      if (r && now - r.createdAt > keepDays * 86_400_000) {
        if (await this.remove(r.id)) removed += 1;
      }
    }
    return removed;
  }
}

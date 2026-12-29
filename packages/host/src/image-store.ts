import { createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ImageCategory, ImageContentMode } from "@iris/protocol";
import { classifyImagePrompt } from "@iris/router";
import { unprotectWithNativeOs } from "./os-keychain-backend.js";
import { type MediaRecipient, type SealedMedia, sealMedia } from "./media-seal.js";
import { type ShredOptions, shredFile } from "./secure-delete.js";

/** The most one picture may weigh as raw bytes over the control channel (decision IMG-5). Not measured on a device. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_KEEP_DAYS = 30;
/** A sealed picture is base64 inside JSON, with the header beside it, so it may weigh about twice the raw limit. */
const MAX_SEALED_BYTES = MAX_IMAGE_BYTES * 2;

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
const SEALED_DIR = "private";
const LEGACY_MAGIC = Buffer.from("IRISE1"); // 6 bytes + 12-byte IV + 16-byte tag + ciphertext

/** What the user is told when a picture cannot be kept because no paired device has a key yet. */
export const NO_RECIPIENT_TEXT =
  "Pair your phone first: pictures are sealed to a paired device, and none has a key yet.";

/** Raised when a picture is to be kept and no paired device has a key yet: it is never kept in clear instead. */
export class NoRecipientError extends Error {
  constructor() {
    super(NO_RECIPIENT_TEXT);
    this.name = "NoRecipientError";
  }
}

export type ImageStoreOptions = {
  /** The device keys pictures are sealed to, read at each save so a phone paired later is included. */
  recipients?: () => Promise<MediaRecipient[]>;
  /** How a deleted file is overwritten. Unset in production; tests use it to look at the bytes before they go. */
  shred?: ShredOptions;
};

/**
 * What the host keeps in clear for a sealed picture: enough to list it per thread and to keep its costs, never its prompt.
 * The bench category is kept too: a coarse label of the prompt, so a keep or discard still lands in the right row.
 */
type IndexRecord = Omit<ImageReceipt, "prompt" | "sentPrompt" | "seed"> & {
  seed: null;
  category: ImageCategory;
};

function indexOf(r: ImageReceipt): IndexRecord {
  return {
    id: r.id,
    threadId: r.threadId,
    engineId: r.engineId,
    model: r.model,
    seed: null,
    width: r.width,
    height: r.height,
    steps: r.steps,
    seconds: r.seconds,
    costUsd: r.costUsd,
    contentMode: r.contentMode,
    createdAt: r.createdAt,
    category: classifyImagePrompt(r.prompt),
  };
}

function safeId(id: string): string {
  if (!SAFE_ID.test(id)) throw new Error("bad image id");
  return id;
}

/** Writes a file through a temporary copy and a rename, so a reader never sees half a file. */
async function writeAtomic(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temp, text, "utf8");
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(temp, file);
      return;
    } catch (err) {
      if (attempt >= 5) {
        await shredFile(temp).catch(() => undefined);
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}

/** The earlier store's file format, read only to move its pictures into the sealed store. */
function openLegacy(key: Buffer, blob: Buffer): Buffer {
  if (blob.length < 34 || !blob.subarray(0, 6).equals(LEGACY_MAGIC)) {
    throw new Error("corrupt encrypted image");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, blob.subarray(6, 18));
  decipher.setAuthTag(blob.subarray(18, 34));
  return Buffer.concat([decipher.update(blob.subarray(34)), decipher.final()]);
}

/**
 * Every picture is kept sealed to the paired devices (media-seal.ts). The host holds no key that opens one, keeps no
 * plaintext of one, and reads only the index beside it. A picture the host can use again is one the device sends back
 * in the request, so the host never needs its pixels from the store.
 */
export class ImageStore {
  private readonly sealedDir: string;
  private readonly legacyDir: string;
  private readonly legacyKeyPath: string;

  constructor(
    private readonly dir: string,
    private readonly opts: ImageStoreOptions = {},
  ) {
    this.sealedDir = path.join(dir, SEALED_DIR);
    this.legacyDir = path.join(dir, "unrestricted");
    this.legacyKeyPath = path.join(path.dirname(dir), "unrestricted.key");
  }

  private async recipients(): Promise<MediaRecipient[]> {
    return this.opts.recipients ? this.opts.recipients() : [];
  }

  /** Overwrites one file, then removes it. True when there was a file. Throws, and keeps the file, when that cannot be done. */
  private shred(file: string): Promise<boolean> {
    return shredFile(file, this.opts.shred);
  }

  private sealedPath(id: string): string {
    return path.join(this.sealedDir, `${safeId(id)}.sealed`);
  }

  private indexPath(id: string): string {
    return path.join(this.sealedDir, `${safeId(id)}.idx.json`);
  }

  /** Seals one picture and its header to every paired device, and keeps its index. Refuses when no device has a key. */
  async save(bytes: Uint8Array, receipt: ImageReceipt): Promise<void> {
    const recipients = await this.recipients();
    if (recipients.length === 0) throw new NoRecipientError();
    const sealed = sealMedia({ id: safeId(receipt.id), header: receipt, bytes, recipients });
    await writeAtomic(this.sealedPath(receipt.id), JSON.stringify(sealed));
    await writeAtomic(this.indexPath(receipt.id), JSON.stringify(indexOf(receipt)));
  }

  /** The sealed picture, for the device to open. The host does not open it. */
  async readSealed(
    id: string,
  ): Promise<{ ok: true; envelope: SealedMedia } | { ok: false; reason: string }> {
    if (!SAFE_ID.test(id)) return { ok: false, reason: "Unknown image." };
    const file = this.sealedPath(id);
    const info = await stat(file).catch(() => null);
    if (!info) return { ok: false, reason: "That image is no longer on this computer." };
    if (info.size > MAX_SEALED_BYTES) {
      return { ok: false, reason: "That image is too large to send to the phone." };
    }
    try {
      return { ok: true, envelope: JSON.parse(await readFile(file, "utf8")) as SealedMedia };
    } catch {
      return { ok: false, reason: "That image could not be read." };
    }
  }

  private async readIndex(id: string): Promise<IndexRecord | null> {
    if (!SAFE_ID.test(id)) return null;
    try {
      return JSON.parse(await readFile(this.indexPath(id), "utf8")) as IndexRecord;
    } catch {
      return null;
    }
  }

  /** The index of one picture, without its prompt, or null when it is not kept. */
  async receipt(id: string): Promise<ImageReceipt | null> {
    const idx = await this.readIndex(id);
    if (!idx) return null;
    const { category: _category, ...rest } = idx;
    void _category;
    return { ...rest, prompt: "", sentPrompt: "" };
  }

  /** The bench category the picture's prompt fell in when it was kept, or null when it is not kept. */
  async category(id: string): Promise<ImageCategory | null> {
    return (await this.readIndex(id))?.category ?? null;
  }

  /** The index of one thread's pictures, newest first. No prompt is in it. */
  async list(threadId: string): Promise<ImageReceipt[]> {
    const names = await readdir(this.sealedDir).catch(() => [] as string[]);
    const all = await Promise.all(
      names
        .filter((n) => n.endsWith(".idx.json"))
        .map((n) => this.receipt(n.slice(0, -".idx.json".length))),
    );
    return all
      .flatMap((r) => (r && r.threadId === threadId ? [r] : []))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  /**
   * Deletes one picture: its sealed copy, its index, and any copy the earlier store left under the same id. Each file is
   * overwritten before it is removed (secure-delete.ts). Returns false when nothing was kept under the id.
   * Throws, and keeps the files it has not yet removed, when one of them cannot be shredded.
   */
  async remove(id: string): Promise<boolean> {
    if (!SAFE_ID.test(id)) return false;
    const files = [
      this.sealedPath(id),
      this.indexPath(id),
      path.join(this.dir, `${id}.png`),
      path.join(this.dir, `${id}.json`),
      path.join(this.legacyDir, `${id}.enc`),
      path.join(this.legacyDir, `${id}.meta.enc`),
    ];
    let had = false;
    for (const file of files) {
      if (await this.shred(file)) had = true;
    }
    return had;
  }

  /**
   * Removes pictures older than the keep window. Returns how many were removed. A picture that cannot be shredded is
   * kept and skipped, so one stuck file does not hold back the rest; the next prune tries it again.
   */
  async prune(now: number, keepDays = IMAGE_KEEP_DAYS): Promise<number> {
    const names = await readdir(this.sealedDir).catch(() => [] as string[]);
    let removed = 0;
    for (const n of names.filter((x) => x.endsWith(".idx.json"))) {
      const r = await this.receipt(n.slice(0, -".idx.json".length));
      if (!r || now - r.createdAt <= keepDays * 86_400_000) continue;
      try {
        if (await this.remove(r.id)) removed += 1;
      } catch {
        // Kept for the next prune.
      }
    }
    return removed;
  }

  /** The earlier store's host key, read only to migrate. Refuses to invent one: a missing key means a picture stays put. */
  private async legacyKey(): Promise<Buffer> {
    const raw = await readFile(this.legacyKeyPath);
    const unsealed = unprotectWithNativeOs(raw.toString("utf8").trim());
    if (unsealed && /^[0-9a-f]{64}$/i.test(unsealed)) return Buffer.from(unsealed, "hex");
    if (raw.length === 32) return raw;
    throw new Error("unrestricted.key exists but is unreadable or corrupt.");
  }

  /**
   * Moves pictures the earlier store kept (plain files, and host-key files) into the sealed store, then shreds the originals.
   * A picture that cannot be read stays where it is. The old host key is shredded only once nothing is left under it.
   * Does nothing while no device has a key.
   */
  async migrateLegacy(): Promise<{ migrated: number; failed: number }> {
    const recipients = await this.recipients();
    if (recipients.length === 0) return { migrated: 0, failed: 0 };
    let migrated = 0;
    let failed = 0;

    const plain = await readdir(this.dir, { withFileTypes: true }).catch(() => []);
    for (const entry of plain) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
      const id = entry.name.slice(0, -".json".length);
      if (!SAFE_ID.test(id)) continue;
      try {
        const receipt = JSON.parse(
          await readFile(path.join(this.dir, entry.name), "utf8"),
        ) as ImageReceipt;
        const bytes = new Uint8Array(await readFile(path.join(this.dir, `${id}.png`)));
        await this.save(bytes, { ...receipt, id });
        await this.shred(path.join(this.dir, `${id}.png`));
        await this.shred(path.join(this.dir, entry.name));
        migrated += 1;
      } catch {
        failed += 1;
      }
    }

    const hostKeyed = await readdir(this.legacyDir).catch(() => [] as string[]);
    for (const name of hostKeyed.filter((n) => n.endsWith(".meta.enc"))) {
      const id = name.slice(0, -".meta.enc".length);
      if (!SAFE_ID.test(id)) continue;
      try {
        const key = await this.legacyKey();
        const receipt = JSON.parse(
          openLegacy(key, await readFile(path.join(this.legacyDir, name))).toString("utf8"),
        ) as ImageReceipt;
        const bytes = openLegacy(key, await readFile(path.join(this.legacyDir, `${id}.enc`)));
        await this.save(new Uint8Array(bytes), { ...receipt, id });
        await this.shred(path.join(this.legacyDir, `${id}.enc`));
        await this.shred(path.join(this.legacyDir, name));
        migrated += 1;
      } catch {
        failed += 1;
      }
    }

    const left = await readdir(this.legacyDir).catch(() => [] as string[]);
    if (left.length === 0) {
      await rm(this.legacyDir, { recursive: true, force: true });
      try {
        await this.shred(this.legacyKeyPath);
      } catch {
        failed += 1; // The old key stays for the next run to shred.
      }
    }
    return { migrated, failed };
  }
}

import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ImageContentMode } from "@iris/protocol";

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

/** Full images stay on the host. The phone gets metadata first and one image at a time on request. */
export class ImageStore {
  constructor(private readonly dir: string) {}

  private file(id: string, ext: string): string {
    if (!SAFE_ID.test(id)) throw new Error("bad image id");
    return path.join(this.dir, `${id}.${ext}`);
  }

  async save(bytes: Uint8Array, receipt: ImageReceipt): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.file(receipt.id, "png"), bytes);
    await writeFile(this.file(receipt.id, "json"), JSON.stringify(receipt), "utf8");
  }

  async receipt(id: string): Promise<ImageReceipt | null> {
    try {
      return JSON.parse(await readFile(this.file(id, "json"), "utf8")) as ImageReceipt;
    } catch {
      return null;
    }
  }

  /** The image bytes, or a reason it cannot be sent. */
  async read(id: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: string }> {
    let file: string;
    try {
      file = this.file(id, "png");
    } catch {
      return { ok: false, reason: "Unknown image." };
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
    const names = await readdir(this.dir).catch(() => [] as string[]);
    const all = await Promise.all(
      names
        .filter((n) => n.endsWith(".json"))
        .map((n) => this.receipt(n.slice(0, -".json".length))),
    );
    return all
      .flatMap((r) => (r && r.threadId === threadId ? [r] : []))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Deletes one image and its receipt. Returns false when the id is unknown or unsafe. */
  async remove(id: string): Promise<boolean> {
    let png: string;
    let json: string;
    try {
      png = this.file(id, "png");
      json = this.file(id, "json");
    } catch {
      return false;
    }
    const had = (await this.receipt(id)) !== null;
    await rm(png, { force: true });
    await rm(json, { force: true });
    return had;
  }

  /** Removes images older than the keep window. Returns how many were removed. */
  async prune(now: number, keepDays = IMAGE_KEEP_DAYS): Promise<number> {
    const names = await readdir(this.dir).catch(() => [] as string[]);
    let removed = 0;
    for (const n of names.filter((x) => x.endsWith(".json"))) {
      const id = n.slice(0, -".json".length);
      const r = await this.receipt(id);
      if (r && now - r.createdAt > keepDays * 86_400_000) {
        await rm(this.file(id, "png"), { force: true });
        await rm(this.file(id, "json"), { force: true });
        removed += 1;
      }
    }
    return removed;
  }
}

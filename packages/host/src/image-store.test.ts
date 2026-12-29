import { createCipheriv, generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageStore, MAX_IMAGE_BYTES, NoRecipientError, type ImageReceipt } from "./image-store.js";
import { type MediaRecipient, mediaKeyId, openMedia } from "./media-seal.js";

/** A phone's key pair as the phone holds it: raw 32-byte keys, and the record the host keeps (public key only). */
function phone(): { privateKey: Buffer; publicKey: Buffer; record: MediaRecipient } {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const priv = Buffer.from((privateKey.export({ format: "jwk" }) as { d: string }).d, "base64url");
  const pub = Buffer.from((publicKey.export({ format: "jwk" }) as { x: string }).x, "base64url");
  return {
    privateKey: priv,
    publicKey: pub,
    record: { kid: mediaKeyId(pub), publicKey: pub.toString("base64") },
  };
}

const receipt = (over: Partial<ImageReceipt> = {}): ImageReceipt => ({
  id: "img1",
  threadId: "t1",
  engineId: "e",
  model: null,
  seed: 1,
  width: 512,
  height: 512,
  steps: 20,
  seconds: 3,
  costUsd: 0,
  prompt: "a fox",
  sentPrompt: "a fox",
  contentMode: "safe",
  createdAt: 1_000,
  ...over,
});

async function freshDir(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), "iris-img-"));
}

/** Records the bytes of each file the store is about to shred, as they stand just before the file is cut and removed. */
function recordShreds() {
  const seen = new Map<string, Buffer>();
  return {
    seen,
    options: {
      afterOverwrite: async (file: string) => {
        seen.set(file, await readFile(file));
      },
    },
  };
}

/** A picture as the earlier store wrote it: IRISE1, AES-256-GCM under the host key. */
function sealLegacy(key: Buffer, plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([Buffer.from("IRISE1"), iv, c.getAuthTag(), enc]);
}

/** Every file under a folder, with its bytes. */
async function everyFile(dir: string): Promise<Array<{ name: string; bytes: Buffer }>> {
  const out: Array<{ name: string; bytes: Buffer }> = [];
  const walk = async (d: string) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else out.push({ name: p, bytes: await readFile(p) });
    }
  };
  await walk(dir);
  return out;
}

/** A store whose recipients are the given phones (the host's list of device keys). */
async function store(devices: MediaRecipient[] = [phone().record]) {
  const dir = path.join(await freshDir(), "images");
  return new ImageStore(dir, { recipients: async () => devices });
}

describe("ImageStore (sealed to each paired device)", () => {
  it("seals a picture so that no plaintext of it, its prompt or its header reaches the disk", async () => {
    const dir = path.join(await freshDir(), "images");
    const s = new ImageStore(dir, { recipients: async () => [phone().record] });
    await s.save(new Uint8Array([1, 2, 3, 250]), receipt({ prompt: "a secret fox" }));
    const files = await everyFile(path.dirname(dir));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      expect(f.bytes.includes(Buffer.from("a secret fox"))).toBe(false);
      expect(f.bytes.includes(Buffer.from([1, 2, 3, 250]))).toBe(false);
      expect(f.name.endsWith(".png")).toBe(false);
    }
  });

  it("the paired phone opens its picture with its own key: the header and the bytes", async () => {
    const p = phone();
    const s = new ImageStore(path.join(await freshDir(), "images"), {
      recipients: async () => [p.record],
    });
    await s.save(new Uint8Array([9, 8, 7]), receipt({ prompt: "a fox" }));
    const got = await s.readSealed("img1");
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const out = openMedia(got.envelope, p);
    expect((out.header as ImageReceipt).prompt).toBe("a fox");
    expect(Array.from(out.bytes)).toEqual([9, 8, 7]);
  });

  it("the host cannot open a sealed picture: a key the host holds does not open it", async () => {
    const p = phone();
    const s = new ImageStore(path.join(await freshDir(), "images"), {
      recipients: async () => [p.record],
    });
    await s.save(new Uint8Array([1]), receipt());
    const got = await s.readSealed("img1");
    if (!got.ok) throw new Error("expected a sealed picture");
    const hostKey = phone();
    expect(() => openMedia(got.envelope, hostKey)).toThrow();
  });

  it("refuses to keep a picture while no device has a key, and writes nothing", async () => {
    const dir = path.join(await freshDir(), "images");
    const s = new ImageStore(dir, { recipients: async () => [] });
    await expect(s.save(new Uint8Array([1]), receipt())).rejects.toBeInstanceOf(NoRecipientError);
    expect(await everyFile(path.dirname(dir))).toEqual([]);
  });

  it("gives the gallery list without the prompt, newest first, one thread at a time", async () => {
    const s = await store();
    await s.save(new Uint8Array([1]), receipt({ id: "a", createdAt: 1 }));
    await s.save(new Uint8Array([1]), receipt({ id: "b", createdAt: 2 }));
    await s.save(new Uint8Array([1]), receipt({ id: "c", threadId: "other" }));
    const list = await s.list("t1");
    expect(list.map((r) => r.id)).toEqual(["b", "a"]);
    expect(list.every((r) => r.prompt === "" && r.sentPrompt === "" && r.seed === null)).toBe(true);
    expect(JSON.stringify(list)).not.toContain("a fox");
  });

  it("never hands the host's own code the bytes: read() refuses a sealed picture", async () => {
    const s = await store();
    await s.save(new Uint8Array([1, 2]), receipt());
    expect((s as unknown as { read?: unknown }).read).toBeUndefined();
  });

  it("refuses an id that could leave the folder", async () => {
    const s = await store();
    expect(await s.readSealed("../secrets")).toEqual({ ok: false, reason: "Unknown image." });
    await expect(s.save(new Uint8Array([1]), receipt({ id: "../x" }))).rejects.toThrow(
      /bad image id/,
    );
  });

  it("says so when a picture is gone, and when it is too large for the channel", async () => {
    const dir = path.join(await freshDir(), "images");
    const s = new ImageStore(dir, { recipients: async () => [phone().record] });
    expect(await s.readSealed("nope")).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/no longer/),
    });
    await s.save(new Uint8Array([1]), receipt({ id: "big" }));
    await writeFile(
      path.join(dir, "private", "big.sealed"),
      new Uint8Array(MAX_IMAGE_BYTES * 2 + 1),
    );
    expect(await s.readSealed("big")).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/too large/),
    });
  });

  it("removes one picture and its record", async () => {
    const s = await store();
    await s.save(new Uint8Array([1]), receipt({ id: "gone" }));
    expect(await s.remove("gone")).toBe(true);
    expect(await s.receipt("gone")).toBeNull();
    expect(await s.remove("gone")).toBe(false);
    expect(await s.remove("../x")).toBe(false);
  });

  it("prunes pictures past the keep window and keeps newer ones", async () => {
    const s = await store();
    const day = 86_400_000;
    await s.save(new Uint8Array([1]), receipt({ id: "old", createdAt: 0 }));
    await s.save(new Uint8Array([1]), receipt({ id: "new", createdAt: 40 * day }));
    expect(await s.prune(45 * day, 30)).toBe(1);
    expect(await s.receipt("old")).toBeNull();
    expect(await s.receipt("new")).not.toBeNull();
  });

  it("remove overwrites the sealed copy and its index before it deletes them", async () => {
    const dir = path.join(await freshDir(), "images");
    const rec = recordShreds();
    const s = new ImageStore(dir, { recipients: async () => [phone().record], shred: rec.options });
    await s.save(new Uint8Array([1, 2, 3]), receipt({ id: "wipe" }));
    const sealedFile = path.join(dir, "private", "wipe.sealed");
    const indexFile = path.join(dir, "private", "wipe.idx.json");
    const sealedBefore = await readFile(sealedFile);
    const indexBefore = await readFile(indexFile);
    expect(await s.remove("wipe")).toBe(true);
    expect(rec.seen.get(sealedFile)?.length).toBe(sealedBefore.length);
    expect(rec.seen.get(sealedFile)?.equals(sealedBefore)).toBe(false);
    expect(rec.seen.get(indexFile)?.equals(indexBefore)).toBe(false);
    await expect(stat(sealedFile)).rejects.toThrow();
    await expect(stat(indexFile)).rejects.toThrow();
    expect(await s.remove("wipe")).toBe(false);
  });

  it("remove also shreds the copies the earlier store left under the same id", async () => {
    const dir = path.join(await freshDir(), "images");
    const legacyDir = path.join(dir, "unrestricted");
    await mkdir(legacyDir, { recursive: true });
    const copies: Array<[string, Buffer]> = [
      [path.join(dir, "old.png"), Buffer.from("plain picture bytes")],
      [path.join(dir, "old.json"), Buffer.from('{"prompt":"old fox"}')],
      [path.join(legacyDir, "old.enc"), Buffer.from("IRISE1 picture bytes")],
      [path.join(legacyDir, "old.meta.enc"), Buffer.from("IRISE1 receipt bytes")],
    ];
    for (const [file, bytes] of copies) await writeFile(file, bytes);
    const rec = recordShreds();
    const s = new ImageStore(dir, { recipients: async () => [phone().record], shred: rec.options });
    expect(await s.remove("old")).toBe(true);
    for (const [file, bytes] of copies) {
      expect(rec.seen.get(file)?.length).toBe(bytes.length);
      expect(rec.seen.get(file)?.equals(bytes)).toBe(false);
      await expect(stat(file)).rejects.toThrow();
    }
  });

  it("keeps a picture whole when its sealed copy cannot be shredded", async () => {
    const dir = path.join(await freshDir(), "images");
    const s = new ImageStore(dir, { recipients: async () => [phone().record] });
    await s.save(new Uint8Array([1]), receipt({ id: "stuck" }));
    const sealedFile = path.join(dir, "private", "stuck.sealed");
    await rm(sealedFile);
    await mkdir(sealedFile);
    await expect(s.remove("stuck")).rejects.toThrow(/not a plain file/);
    expect(await s.receipt("stuck")).not.toBeNull();
  });

  it("prune skips a picture it cannot shred and still removes the others", async () => {
    const dir = path.join(await freshDir(), "images");
    const s = new ImageStore(dir, { recipients: async () => [phone().record] });
    const day = 86_400_000;
    await s.save(new Uint8Array([1]), receipt({ id: "stuck-old", createdAt: 0 }));
    await s.save(new Uint8Array([1]), receipt({ id: "old", createdAt: 0 }));
    await s.save(new Uint8Array([1]), receipt({ id: "new", createdAt: 40 * day }));
    const stuck = path.join(dir, "private", "stuck-old.sealed");
    await rm(stuck);
    await mkdir(stuck);
    expect(await s.prune(45 * day, 30)).toBe(1);
    expect(await s.receipt("old")).toBeNull();
    expect(await s.receipt("stuck-old")).not.toBeNull();
    expect(await s.receipt("new")).not.toBeNull();
  });
});

describe("ImageStore migration of pictures kept by the earlier store", () => {
  it("seals a legacy plaintext picture and deletes the plaintext", async () => {
    const root = await freshDir();
    const dir = path.join(root, "images");
    await mkdir(dir, { recursive: true });
    const p = phone();
    await writeFile(path.join(dir, "leg1.png"), new Uint8Array([4, 5, 6]));
    await writeFile(
      path.join(dir, "leg1.json"),
      JSON.stringify(receipt({ id: "leg1", prompt: "old plain fox", contentMode: "safe" })),
    );
    const s = new ImageStore(dir, { recipients: async () => [p.record] });
    expect(await s.migrateLegacy()).toEqual({ migrated: 1, failed: 0 });
    expect(await readdir(dir)).not.toContain("leg1.png");
    expect(await readdir(dir)).not.toContain("leg1.json");
    const got = await s.readSealed("leg1");
    if (!got.ok) throw new Error("expected the migrated picture");
    const out = openMedia(got.envelope, p);
    expect((out.header as ImageReceipt).prompt).toBe("old plain fox");
    expect(Array.from(out.bytes)).toEqual([4, 5, 6]);
  });

  it("seals a legacy host-key picture, then removes the old key when nothing is left under it", async () => {
    const root = await freshDir();
    const dir = path.join(root, "images");
    const legacyDir = path.join(dir, "unrestricted");
    await mkdir(legacyDir, { recursive: true });
    const key = randomBytes(32);
    await writeFile(path.join(root, "unrestricted.key"), key); // the raw 32-byte form the earlier store accepted
    const seal = (plain: Buffer) => {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, iv);
      const enc = Buffer.concat([c.update(plain), c.final()]);
      return Buffer.concat([Buffer.from("IRISE1"), iv, c.getAuthTag(), enc]);
    };
    const p = phone();
    await writeFile(path.join(legacyDir, "old-u.enc"), seal(Buffer.from([7, 7, 7])));
    await writeFile(
      path.join(legacyDir, "old-u.meta.enc"),
      seal(
        Buffer.from(
          JSON.stringify(
            receipt({ id: "old-u", prompt: "old private fox", contentMode: "unrestricted" }),
          ),
        ),
      ),
    );
    const s = new ImageStore(dir, { recipients: async () => [p.record] });
    expect(await s.migrateLegacy()).toEqual({ migrated: 1, failed: 0 });
    expect(await readdir(legacyDir).catch(() => [])).toEqual([]);
    await expect(stat(path.join(root, "unrestricted.key"))).rejects.toThrow();
    const got = await s.readSealed("old-u");
    if (!got.ok) throw new Error("expected the migrated picture");
    expect((openMedia(got.envelope, p).header as ImageReceipt).prompt).toBe("old private fox");
  });

  it("leaves legacy pictures in place until a device has a key, then migrates them", async () => {
    const dir = path.join(await freshDir(), "images");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "wait.png"), new Uint8Array([1]));
    await writeFile(
      path.join(dir, "wait.json"),
      JSON.stringify(receipt({ id: "wait", contentMode: "safe" })),
    );
    const none = new ImageStore(dir, { recipients: async () => [] });
    expect(await none.migrateLegacy()).toEqual({ migrated: 0, failed: 0 });
    expect(await readdir(dir)).toContain("wait.png");
    const later = new ImageStore(dir, { recipients: async () => [phone().record] });
    expect(await later.migrateLegacy()).toEqual({ migrated: 1, failed: 0 });
    expect(await readdir(dir)).not.toContain("wait.png");
    expect(await later.migrateLegacy()).toEqual({ migrated: 0, failed: 0 });
  });

  it("keeps a legacy picture it cannot read, and keeps the old key for it", async () => {
    const root = await freshDir();
    const dir = path.join(root, "images");
    const legacyDir = path.join(dir, "unrestricted");
    await mkdir(legacyDir, { recursive: true });
    await writeFile(path.join(root, "unrestricted.key"), randomBytes(32));
    await writeFile(path.join(legacyDir, "bad.enc"), Buffer.from("not a picture"));
    await writeFile(path.join(legacyDir, "bad.meta.enc"), Buffer.from("not a receipt"));
    const s = new ImageStore(dir, { recipients: async () => [phone().record] });
    expect(await s.migrateLegacy()).toEqual({ migrated: 0, failed: 1 });
    expect(await readdir(legacyDir)).toContain("bad.meta.enc");
    await stat(path.join(root, "unrestricted.key"));
  });

  it("shreds each original it moves, and the old key, before deleting them", async () => {
    const root = await freshDir();
    const dir = path.join(root, "images");
    const legacyDir = path.join(dir, "unrestricted");
    await mkdir(legacyDir, { recursive: true });
    const key = randomBytes(32);
    const keyFile = path.join(root, "unrestricted.key");
    await writeFile(keyFile, key);
    const plainPng = path.join(dir, "mv.png");
    const plainJson = path.join(dir, "mv.json");
    const encFile = path.join(legacyDir, "mv-u.enc");
    const metaFile = path.join(legacyDir, "mv-u.meta.enc");
    await writeFile(plainPng, new Uint8Array([4, 5, 6]));
    await writeFile(plainJson, JSON.stringify(receipt({ id: "mv", contentMode: "safe" })));
    await writeFile(encFile, sealLegacy(key, Buffer.from([7])));
    await writeFile(
      metaFile,
      sealLegacy(
        key,
        Buffer.from(JSON.stringify(receipt({ id: "mv-u", contentMode: "unrestricted" }))),
      ),
    );
    const originals = new Map<string, Buffer>();
    for (const f of [plainPng, plainJson, encFile, metaFile, keyFile])
      originals.set(f, await readFile(f));
    const rec = recordShreds();
    const s = new ImageStore(dir, { recipients: async () => [phone().record], shred: rec.options });
    expect(await s.migrateLegacy()).toEqual({ migrated: 2, failed: 0 });
    for (const [file, bytes] of originals) {
      expect(rec.seen.get(file)?.length).toBe(bytes.length);
      expect(rec.seen.get(file)?.equals(bytes)).toBe(false);
      await expect(stat(file)).rejects.toThrow();
    }
  });
});

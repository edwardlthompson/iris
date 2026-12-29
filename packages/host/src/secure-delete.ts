import { createHash, randomFillSync } from "node:crypto";
import { type FileHandle, lstat, open, unlink } from "node:fs/promises";

/** Bytes written per call while overwriting: small enough to keep memory flat, large enough to be quick. */
const CHUNK_BYTES = 64 * 1024;

/** Errors Windows gives when an indexer or antivirus holds the file for a moment. Those unlinks are retried. */
const RETRY_CODES = new Set(["EBUSY", "EPERM", "EACCES"]);

export type ShredOptions = {
  /**
   * Called once the last overwrite is written, flushed and read back, and before the file is cut to zero and removed.
   * Tests use it to see the bytes that are left. Production leaves it unset.
   */
  afterOverwrite?: (file: string) => Promise<void> | void;
};

/** Three passes: zeros, ones, then random bytes. The pattern follows the DoD 5220.22-M three-pass overwrite. */
const PASSES: Array<(chunk: Buffer) => void> = [
  (chunk) => chunk.fill(0x00),
  (chunk) => chunk.fill(0xff),
  (chunk) => randomFillSync(chunk),
];

async function statOrNull(file: string) {
  try {
    return await lstat(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/** Writes one pass over every byte, in order. Returns a digest of the bytes written, to check the pass against. */
async function writePass(
  fh: FileHandle,
  size: number,
  fill: (chunk: Buffer) => void,
): Promise<Buffer> {
  const buf = Buffer.alloc(Math.min(CHUNK_BYTES, size));
  const written = createHash("sha256");
  for (let at = 0; at < size; at += buf.length) {
    const chunk = buf.subarray(0, Math.min(buf.length, size - at));
    fill(chunk);
    written.update(chunk);
    for (let done = 0; done < chunk.length;) {
      const { bytesWritten } = await fh.write(chunk, done, chunk.length - done, at + done);
      if (bytesWritten <= 0) throw new Error("the overwrite stopped before the end of the file");
      done += bytesWritten;
    }
  }
  return written.digest();
}

/** Reads the whole file back and returns a digest of it, to compare with the last pass. */
async function readDigest(fh: FileHandle, size: number): Promise<Buffer> {
  const buf = Buffer.alloc(Math.min(CHUNK_BYTES, size));
  const hash = createHash("sha256");
  for (let at = 0; at < size;) {
    const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - at), at);
    if (bytesRead <= 0) throw new Error("the file is shorter than it was");
    hash.update(buf.subarray(0, bytesRead));
    at += bytesRead;
  }
  return hash.digest();
}

/** Unlinks the file, retrying briefly while Windows holds it, and confirms that it is gone. */
async function unlinkConfirmed(file: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await unlink(file);
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (code === "ENOENT") break;
      if (attempt >= 5 || !RETRY_CODES.has(code)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
  if ((await statOrNull(file)) !== null) {
    throw new Error("the file is still there after it was removed");
  }
}

/**
 * Removes a file so that its old bytes cannot be read back with ordinary tools.
 *
 * The file is overwritten in place with three passes (zeros, ones, random), each flushed to disk. The last pass is read back
 * and checked. Then the file is cut to zero length, unlinked, and the removal is confirmed.
 * Anything that is not a plain file (a folder, a link, a junction) is refused and left alone, so an overwrite never goes through a link.
 *
 * Returns true when a file was removed and false when there was none. Throws, and leaves the file where it is, when it cannot be shredded.
 *
 * Limits: overwriting cannot reach every copy of the data. On an SSD the controller decides which flash cells a write lands in, and
 * a journaling or snapshotting filesystem can keep an older copy. What keeps such remnants unreadable is the encryption: the
 * picture is sealed to the paired phones, and the host holds no key that opens it.
 */
export async function shredFile(file: string, opts: ShredOptions = {}): Promise<boolean> {
  const before = await statOrNull(file);
  if (!before) return false;
  if (!before.isFile()) throw new Error("refusing to shred: the path is not a plain file");
  const fh = await open(file, "r+");
  try {
    const now = await fh.stat();
    if (!now.isFile() || now.dev !== before.dev || (before.ino !== 0 && now.ino !== before.ino)) {
      throw new Error("refusing to shred: the file changed while it was being opened");
    }
    let last: Buffer = Buffer.alloc(0);
    for (const fill of PASSES) {
      last = await writePass(fh, now.size, fill);
      await fh.sync();
    }
    if (!(await readDigest(fh, now.size)).equals(last)) {
      throw new Error("the last overwrite did not read back as written");
    }
    await opts.afterOverwrite?.(file);
    await fh.truncate(0);
    await fh.sync();
  } finally {
    await fh.close();
  }
  await unlinkConfirmed(file);
  return true;
}

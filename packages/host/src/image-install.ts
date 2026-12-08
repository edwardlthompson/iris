import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rename, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";

/** A weight file the installer may fetch. The URL, size and hash are the published values for that file. */
export type ImageModelFile = {
  id: string;
  label: string;
  fileName: string;
  url: string;
  bytes: number;
  sha256: string;
  license: string;
  /** Artificial Analysis Arena Elo / score metadata for display. */
  aaElo?: number;
  /** Benchmark quality score (0-100) for sorting best-to-worst. */
  score?: number;
  /** Minimum GPU VRAM in MB recommended to run comfortably. */
  minVramMb?: number;
  /** Short hardware/recipe note shown in the catalogue. */
  notes?: string;
  /** Description of the art style it generates and what it specializes at. */
  artStyle?: string;
  /** Verified sample image URL illustrating the model's output. */
  sampleImage?: string;
  /** True when the base model weights are safety-aligned / censored even locally. */
  censored?: boolean;
};

export type InstallProgress = { done: number; total: number };

export type InstallOptions = {
  fetch?: typeof fetch;
  /** Free bytes on the drive that holds the folder. Tests inject it; the default asks the operating system. */
  freeBytes?: (dir: string) => Promise<number>;
  onProgress?: (p: InstallProgress) => void;
  signal?: AbortSignal;
};

/** Left free after the file lands, so the engine and the system keep room to work. */
export const INSTALL_HEADROOM_BYTES = 1024 ** 3;

export type InstallPlan = {
  id: string;
  label: string;
  destination: string;
  bytes: number;
  license: string;
  /** missing: nothing yet. partial: a resumable download is on disk. installed: the finished file is there. conflict: a different file has the name. */
  state: "missing" | "partial" | "installed" | "conflict";
  /** Bytes already on disk for this file (partial or finished). */
  haveBytes: number;
  /** Bytes still to download. */
  needBytes: number;
  freeBytes: number | null;
  canInstall: boolean;
  reason: string | null;
};

export type InstallResult = {
  status: "installed" | "already-installed";
  path: string;
  bytes: number;
};

const HASH_RE = /^[0-9a-f]{64}$/;

/** One plain file name: no folders, no parent references, no leading dot. */
export function isSafeFileName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes("..");
}

function gigabytes(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function sizeOf(path: string): Promise<number | null> {
  try {
    return (await stat(path)).size;
  } catch {
    return null;
  }
}

/** Bytes the operating system says are free for ordinary users on the drive that holds `dir`. */
export async function diskFreeBytes(dir: string): Promise<number> {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Says what installing the file would do, without downloading anything. */
export async function planModelInstall(
  model: ImageModelFile,
  modelsDir: string,
  opts: Pick<InstallOptions, "freeBytes"> = {},
): Promise<InstallPlan> {
  const destination = join(modelsDir, model.fileName);
  const base = {
    id: model.id,
    label: model.label,
    destination,
    bytes: model.bytes,
    license: model.license,
  };
  const refuse = (reason: string): InstallPlan => ({
    ...base,
    state: "missing",
    haveBytes: 0,
    needBytes: model.bytes,
    freeBytes: null,
    canInstall: false,
    reason,
  });

  if (!isSafeFileName(model.fileName) || !HASH_RE.test(model.sha256) || model.bytes <= 0) {
    return refuse("The model entry is malformed, so nothing was downloaded.");
  }
  if (!(await isDirectory(modelsDir))) {
    return refuse(
      `The models folder is missing: ${modelsDir}. Install ComfyUI first, then point Iris at its models\\checkpoints folder.`,
    );
  }

  const finished = await sizeOf(destination);
  if (finished !== null) {
    if (finished === model.bytes) {
      return {
        ...base,
        state: "installed",
        haveBytes: finished,
        needBytes: 0,
        freeBytes: null,
        canInstall: false,
        reason: null,
      };
    }
    return {
      ...base,
      state: "conflict",
      haveBytes: finished,
      needBytes: model.bytes,
      freeBytes: null,
      canInstall: false,
      reason: `A different file named ${model.fileName} is already in the folder (${finished} bytes). Move it aside, then install again.`,
    };
  }

  const partial = (await sizeOf(`${destination}.part`)) ?? 0;
  const haveBytes = partial > model.bytes ? 0 : partial;
  const needBytes = model.bytes - haveBytes;
  const free = await (opts.freeBytes ?? diskFreeBytes)(modelsDir);
  const enough = free >= needBytes + INSTALL_HEADROOM_BYTES;
  return {
    ...base,
    state: haveBytes > 0 ? "partial" : "missing",
    haveBytes,
    needBytes,
    freeBytes: free,
    canInstall: enough,
    reason: enough
      ? null
      : `Not enough free space: ${model.fileName} needs ${gigabytes(needBytes)} plus 1 GB spare, and ${gigabytes(free)} is free on this drive.`,
  };
}

/**
 * Downloads one model file into `modelsDir`, resuming a partial download, checking the size and SHA-256, and only then
 * moving it to its final name. A download that fails its check is removed; one that stops early is kept for resuming.
 */
const PARALLEL_CONCURRENCY = 16;
const PARALLEL_CHUNK_BYTES = 16 * 1024 * 1024;
const PARALLEL_MIN_BYTES = 16 * 1024 * 1024;

/** Downloads large files over 16 parallel HTTP Range connections directly to the resolved CDN URL. */
async function tryParallelDownload(
  fetchFn: typeof fetch,
  url: string,
  part: string,
  total: number,
  opts: InstallOptions,
): Promise<boolean> {
  if (total < PARALLEL_MIN_BYTES) return false;
  let supportsRange = false;
  let directUrl = url;
  try {
    const head = await fetchFn(url, {
      method: "HEAD",
      redirect: "follow",
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    const ranges = head.headers.get("accept-ranges") || "";
    const len = Number(head.headers.get("content-length") || 0);
    supportsRange = head.ok && /bytes/i.test(ranges) && len === total;
    if (head.url) directUrl = head.url;
  } catch {
    return false;
  }
  if (!supportsRange) return false;

  const chunks: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < total; start += PARALLEL_CHUNK_BYTES) {
    chunks.push({ start, end: Math.min(total - 1, start + PARALLEL_CHUNK_BYTES - 1) });
  }
  const fh = await open(part, "w+");
  let done = 0;
  let nextIdx = 0;
  try {
    await fh.truncate(total);
    const worker = async (): Promise<void> => {
      while (nextIdx < chunks.length) {
        if (opts.signal?.aborted) throw new Error("aborted");
        const chunk = chunks[nextIdx++]!;
        let res = await fetchFn(directUrl, {
          headers: { range: `bytes=${chunk.start}-${chunk.end}` },
          redirect: "follow",
          ...(opts.signal ? { signal: opts.signal } : {}),
        });
        if ((res.status === 403 || res.status === 404) && directUrl !== url) {
          directUrl = url;
          res = await fetchFn(url, {
            headers: { range: `bytes=${chunk.start}-${chunk.end}` },
            redirect: "follow",
            ...(opts.signal ? { signal: opts.signal } : {}),
          });
        }
        if (res.status !== 206 || !res.body) {
          throw new Error(`Range request returned ${res.status}`);
        }
        let offset = chunk.start;
        const reader = (res.body as unknown as ReadableStream<Uint8Array>).getReader();
        while (true) {
          const { value, done: eof } = await reader.read();
          if (eof) break;
          if (value?.length) {
            await fh.write(value, 0, value.length, offset);
            offset += value.length;
            done += value.length;
            opts.onProgress?.({ done, total });
          }
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL_CONCURRENCY, chunks.length) }, () => worker()),
    );
    return true;
  } catch {
    if (opts.signal?.aborted) throw new Error("aborted");
    await rm(part, { force: true }).catch(() => {});
    return false;
  } finally {
    await fh.close().catch(() => {});
  }
}

export async function installImageModel(
  model: ImageModelFile,
  modelsDir: string,
  opts: InstallOptions = {},
): Promise<InstallResult> {
  const plan = await planModelInstall(model, modelsDir, opts);
  if (plan.state === "installed") {
    if ((await sha256File(plan.destination)) !== model.sha256) {
      throw new Error(
        `${model.fileName} is already there but does not match the published checksum. Move it aside, then install again.`,
      );
    }
    return { status: "already-installed", path: plan.destination, bytes: model.bytes };
  }
  if (!plan.canInstall) throw new Error(plan.reason ?? "This model cannot be installed here.");

  const part = `${plan.destination}.part`;
  let have = plan.haveBytes;
  if (have === 0) await rm(part, { force: true }); // a partial larger than the file is never resumed

  if (have < model.bytes) {
    const fetchFn = opts.fetch ?? fetch;
    const usedParallel =
      have === 0 ? await tryParallelDownload(fetchFn, model.url, part, model.bytes, opts) : false;
    if (!usedParallel) {
      const headers: Record<string, string> = have > 0 ? { range: `bytes=${have}-` } : {};
      const res = await fetchFn(model.url, {
        headers,
        redirect: "follow",
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
      if (!res.ok)
        throw new Error(
          `Download failed: the server answered ${res.status} for ${model.fileName}.`,
        );
      if (res.status === 200 && have > 0) have = 0; // the server ignored the range, so start over
      if (!res.body)
        throw new Error(`Download failed: the server sent no data for ${model.fileName}.`);

      let done = have;
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          done += chunk.length;
          opts.onProgress?.({ done, total: model.bytes });
          callback(null, chunk);
        },
      });
      await pipeline(
        Readable.fromWeb(res.body as unknown as NodeWebReadableStream),
        meter,
        createWriteStream(part, { flags: have > 0 ? "a" : "w" }),
      );
    }
  }

  const size = (await sizeOf(part)) ?? 0;
  if (size < model.bytes) {
    throw new Error(
      `The download stopped at ${size} of ${model.bytes} bytes. Run the install again to resume.`,
    );
  }
  if (size > model.bytes) {
    await rm(part, { force: true });
    throw new Error(
      "The download was larger than the published file, so it was removed. Run the install again.",
    );
  }
  if ((await sha256File(part)) !== model.sha256) {
    await rm(part, { force: true });
    throw new Error(
      `Checksum mismatch for ${model.fileName}: the download was corrupt and has been removed. Run the install again.`,
    );
  }
  await rename(part, plan.destination);
  return { status: "installed", path: plan.destination, bytes: model.bytes };
}

import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  diskFreeBytes,
  installImageModel,
  isSafeFileName,
  planModelInstall,
  type ImageModelFile,
  type InstallProgress,
} from "./image-install.js";

// A deterministic 300 KB stand-in for a model file. The tests check real bytes without fetching a real model.
const BODY = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 31 + 7) % 251));
const BAD = Buffer.from(BODY);
BAD[5] = (BAD[5] ?? 0) ^ 0xff; // same length, different bytes
const SHA = createHash("sha256").update(BODY).digest("hex");
const ROOM = { freeBytes: async () => 10 * 1024 ** 3 };

type Mode = "normal" | "ignoreRange" | "corrupt" | "truncate";
let mode: Mode = "normal";
const seenRanges: string[] = [];
let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (req.url !== "/model.safetensors") {
      res.writeHead(404).end();
      return;
    }
    const range = req.headers.range ?? "";
    seenRanges.push(range);
    const match = /^bytes=(\d+)-$/.exec(range);
    const source = mode === "corrupt" ? BAD : BODY;
    const start = match && mode !== "ignoreRange" ? Number(match[1]) : 0;
    if (start > 0) {
      res.writeHead(206, {
        "content-length": String(source.length - start),
        "content-range": `bytes ${start}-${source.length - 1}/${source.length}`,
      });
      res.end(source.subarray(start));
      return;
    }
    res.writeHead(200, { "content-length": String(source.length) });
    if (mode === "truncate") {
      // Send part of the file, then drop the connection once the client has read it, like a network cut.
      res.write(source.subarray(0, 150_000));
      setTimeout(() => res.destroy(), 300);
      return;
    }
    res.end(source);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as { port: number }).port;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

let dir = "";
let models = "";

beforeEach(async () => {
  mode = "normal";
  seenRanges.length = 0;
  dir = await mkdtemp(join(tmpdir(), "iris-models-"));
  models = join(dir, "checkpoints");
  await mkdir(models);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function modelFile(overrides: Partial<ImageModelFile> = {}): ImageModelFile {
  return {
    id: "test",
    label: "Test model",
    fileName: "test-model.safetensors",
    url: `${base}/model.safetensors`,
    bytes: BODY.length,
    sha256: SHA,
    license: "test licence",
    ...overrides,
  };
}

describe("planning an image model install", () => {
  it("plans a missing file in the checkpoints folder with the space it needs", async () => {
    const plan = await planModelInstall(modelFile(), models, ROOM);
    expect(plan).toMatchObject({
      state: "missing",
      canInstall: true,
      haveBytes: 0,
      needBytes: BODY.length,
      reason: null,
    });
    expect(plan.destination).toBe(join(models, "test-model.safetensors"));
  });

  it("refuses a folder that is not there, so Iris never invents a ComfyUI tree", async () => {
    const plan = await planModelInstall(
      modelFile(),
      join(dir, "ComfyUI", "models", "checkpoints"),
      ROOM,
    );
    expect(plan.canInstall).toBe(false);
    expect(plan.reason).toMatch(/models folder is missing/);
  });

  it("refuses when the drive cannot keep 1 GB spare after the file lands", async () => {
    const plan = await planModelInstall(modelFile(), models, {
      freeBytes: async () => BODY.length + 100,
    });
    expect(plan.canInstall).toBe(false);
    expect(plan.reason).toMatch(/Not enough free space/);
  });

  it("refuses a malformed entry: a path in the name, or a hash that is not SHA-256", async () => {
    const traversal = await planModelInstall(
      modelFile({ fileName: "../escape.safetensors" }),
      models,
      ROOM,
    );
    expect(traversal.canInstall).toBe(false);
    expect(traversal.reason).toMatch(/malformed/);
    const badHash = await planModelInstall(modelFile({ sha256: "not-a-hash" }), models, ROOM);
    expect(badHash.canInstall).toBe(false);
  });

  it("reads free space from the operating system by default", async () => {
    expect(await diskFreeBytes(dir)).toBeGreaterThan(0);
  });
});

describe("installing an image model", () => {
  it("downloads, checks the hash, and moves the file into place", async () => {
    const result = await installImageModel(modelFile(), models, ROOM);
    expect(result).toMatchObject({ status: "installed", bytes: BODY.length });
    expect(await readFile(join(models, "test-model.safetensors"))).toEqual(BODY);
    expect(await readdir(models)).toEqual(["test-model.safetensors"]);
  });

  it("resumes a partial download with a Range request", async () => {
    await writeFile(join(models, "test-model.safetensors.part"), BODY.subarray(0, 100_000));
    await installImageModel(modelFile(), models, ROOM);
    expect(seenRanges).toEqual(["bytes=100000-"]);
    expect(await readFile(join(models, "test-model.safetensors"))).toEqual(BODY);
  });

  it("starts over when the server ignores the Range header", async () => {
    mode = "ignoreRange";
    await writeFile(join(models, "test-model.safetensors.part"), BODY.subarray(0, 100_000));
    await installImageModel(modelFile(), models, ROOM);
    expect(await readFile(join(models, "test-model.safetensors"))).toEqual(BODY);
  });

  it("keeps a download that stops early, so the next run resumes from it", async () => {
    mode = "truncate";
    await expect(installImageModel(modelFile(), models, ROOM)).rejects.toThrow();
    const kept = (await stat(join(models, "test-model.safetensors.part"))).size;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(BODY.length);

    mode = "normal";
    seenRanges.length = 0;
    await installImageModel(modelFile(), models, ROOM);
    expect(seenRanges).toEqual([`bytes=${kept}-`]);
    expect(await readFile(join(models, "test-model.safetensors"))).toEqual(BODY);
  });

  it("rejects a corrupt download and removes it, so nothing bad is left in the folder", async () => {
    mode = "corrupt";
    await expect(installImageModel(modelFile(), models, ROOM)).rejects.toThrow(/Checksum mismatch/);
    expect(await readdir(models)).toEqual([]);
  });

  it("refuses to replace a different file that already has the name", async () => {
    await writeFile(join(models, "test-model.safetensors"), Buffer.alloc(1000, 3));
    await expect(installImageModel(modelFile(), models, ROOM)).rejects.toThrow(/Move it aside/);
    expect((await stat(join(models, "test-model.safetensors"))).size).toBe(1000);
    expect(seenRanges).toEqual([]);
  });

  it("reports already installed, with no download, when the file is already there and matches", async () => {
    await writeFile(join(models, "test-model.safetensors"), BODY);
    const result = await installImageModel(modelFile(), models, ROOM);
    expect(result.status).toBe("already-installed");
    expect(seenRanges).toEqual([]);
  });

  it("reports progress that rises and ends at the full size", async () => {
    const seen: InstallProgress[] = [];
    await installImageModel(modelFile(), models, { ...ROOM, onProgress: (p) => seen.push(p) });
    expect(seen.length).toBeGreaterThan(0);
    for (let i = 1; i < seen.length; i++)
      expect(seen[i]!.done).toBeGreaterThanOrEqual(seen[i - 1]!.done);
    expect(seen.at(-1)?.done).toBe(BODY.length);
    expect(seen.at(-1)?.total).toBe(BODY.length);
  });
});

describe("file names", () => {
  it("accepts a plain file name and rejects folders, parent references and hidden names", () => {
    expect(isSafeFileName("sd_xl_turbo_1.0_fp16.safetensors")).toBe(true);
    expect(isSafeFileName("../x.safetensors")).toBe(false);
    expect(isSafeFileName("a/b.safetensors")).toBe(false);
    expect(isSafeFileName(".hidden.safetensors")).toBe(false);
    expect(isSafeFileName("")).toBe(false);
  });
});

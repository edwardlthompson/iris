import { testMedia } from "./media-test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeImageEngine } from "@iris/pool";
import { createImageService } from "./image-service.js";
import { openMedia, type SealedMedia } from "./media-seal.js";

const mediaTest = testMedia();

/** A minimal PNG header with the given size. The service only reads the header, so this is enough. */
function pngBase64(width: number, height: number): string {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(b.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return Buffer.from(b).toString("base64");
}

async function service(engines: FakeImageEngine[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-ref-svc-"));
  const svc = createImageService({
    ...mediaTest.options,
    dir,
    discover: async () => engines,
    probe: async () => ({
      gpu: null,
      ramMb: null,
      cpuCores: null,
      arch: null,
      unifiedMemory: false,
      freeDiskMb: null,
      probedAt: 0,
    }),
  });
  const sent: Array<Record<string, unknown>> = [];
  const send = (r: Record<string, unknown>) => void sent.push(r);
  return { svc, sent, send, dir };
}

describe("image service reference pictures", () => {
  it("stores an uploaded reference and replies with its id and size", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle(
      { type: "image_reference", threadId: "t1", name: "fox.png", data: pngBase64(640, 480) },
      send,
    );
    expect(sent[sent.length - 1]).toMatchObject({
      type: "image_reference_saved",
      name: "fox.png",
      width: 640,
      height: 480,
    });
    const id = String(sent[sent.length - 1]?.id);
    await svc.handle({ type: "image_get", id }, send);
    const sealed = sent[sent.length - 1] as { type: string; envelope: SealedMedia };
    expect(sealed).toMatchObject({ type: "image_sealed", id });
    // Only the paired phone can open it: its bytes are the uploaded picture.
    expect(Buffer.from(openMedia(sealed.envelope, mediaTest.phone).bytes)).toEqual(
      Buffer.from(pngBase64(640, 480), "base64"),
    );
  });

  it("refuses an upload that is not a picture, with the reference kind", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle(
      {
        type: "image_reference",
        threadId: "t1",
        name: "x.txt",
        data: Buffer.from("hello").toString("base64"),
      },
      send,
    );
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_error", kind: "reference" });
  });

  it("runs img2img from the stored reference and hands the engine the strength", async () => {
    const eng = new FakeImageEngine({ id: "i2i-svc" });
    const { svc, sent, send } = await service([eng]);
    await svc.handle(
      { type: "image_reference", threadId: "t1", name: "fox.png", data: pngBase64(64, 64) },
      send,
    );
    const id = String(sent[sent.length - 1]?.id);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        engine: "auto",
        op: "img2img",
        inputImageId: id,
        inputData: pngBase64(64, 64),
        strength: 0.35,
      },
      send,
    );
    expect(eng.lastJob).toMatchObject({ op: "img2img", strength: 0.35, inputImageId: id });
    expect(eng.lastInput?.image).toEqual(new Uint8Array(Buffer.from(pngBase64(64, 64), "base64")));
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
  });

  it("a kept picture the phone does not send again is refused with the phone message, and no engine runs", async () => {
    const eng = new FakeImageEngine({ id: "i2i-no-bytes" });
    const { svc, sent, send } = await service([eng]);
    await svc.handle(
      { type: "image_reference", threadId: "t1", name: "fox.png", data: pngBase64(64, 64) },
      send,
    );
    const id = String(sent[sent.length - 1]?.id);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        engine: "auto",
        op: "img2img",
        inputImageId: id,
        strength: 0.35,
      },
      send,
    );
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_error" });
    expect(String(sent[sent.length - 1]?.reason)).toMatch(/sealed to your phone/);
    expect(eng.runs).toBe(0);
  });

  it("refuses an inputData that is not a picture, with the reference kind", async () => {
    const eng = new FakeImageEngine({ id: "i2i-bad" });
    const { svc, sent, send } = await service([eng]);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        engine: "auto",
        op: "img2img",
        inputImageId: "img-x",
        inputData: Buffer.from("hello").toString("base64"),
        strength: 0.35,
      },
      send,
    );
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_error", kind: "reference" });
    expect(eng.runs).toBe(0);
  });
});

describe("image service style reference", () => {
  it("runs style from the stored reference and gives the engine no strength", async () => {
    const eng = new FakeImageEngine({
      id: "style-svc",
      info: { ops: ["generate", "img2img", "style"] },
    });
    const { svc, sent, send } = await service([eng]);
    await svc.handle(
      { type: "image_reference", threadId: "t1", name: "fox.png", data: pngBase64(64, 64) },
      send,
    );
    const id = String(sent[sent.length - 1]?.id);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        engine: "auto",
        op: "style",
        inputImageId: id,
        inputData: pngBase64(64, 64),
        strength: 0.35,
      },
      send,
    );
    expect(eng.lastJob).toMatchObject({ op: "style", inputImageId: id });
    expect(eng.lastJob?.strength).toBeUndefined();
    expect(eng.lastInput?.image).toEqual(new Uint8Array(Buffer.from(pngBase64(64, 64), "base64")));
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
  });
});

describe("image service without a paired device: nothing is made, and nothing is kept", () => {
  it("refuses a generate before any engine runs, names the pairing, and keeps nothing", async () => {
    const eng = new FakeImageEngine({ id: "unpaired" });
    const dir = await mkdtemp(path.join(tmpdir(), "iris-unpaired-"));
    const svc = createImageService({
      dir,
      discover: async () => [eng],
      mediaRecipients: async () => [],
      probe: async () => ({
        gpu: null,
        ramMb: null,
        cpuCores: null,
        arch: null,
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      }),
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a fox", engine: "auto" },
      (r) => void sent.push(r),
    );
    expect(sent.some((m) => m.type === "image_done")).toBe(false);
    expect(eng.runs).toBe(0);
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_error", kind: "pairing" });
    expect(String(sent[sent.length - 1]?.reason)).toMatch(/Pair your phone first/);
  });

  it("refuses a reference upload the same way, and stores no file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-unpaired-ref-"));
    const svc = createImageService({
      dir,
      discover: async () => [],
      mediaRecipients: async () => [],
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle(
      { type: "image_reference", threadId: "t1", name: "fox.png", data: pngBase64(64, 64) },
      (r) => void sent.push(r),
    );
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_error", kind: "pairing" });
    expect(sent.some((m) => m.type === "image_reference_saved")).toBe(false);
  });
});

describe("image service state offers style only when an engine can run it", () => {
  it("lists each engine's ops in the image state, so the phone can offer style", async () => {
    const styler = new FakeImageEngine({
      id: "styler",
      info: { ops: ["generate", "img2img", "style"] },
    });
    const plain = new FakeImageEngine({ id: "plain" });
    const { svc, sent, send } = await service([styler, plain]);
    await svc.handle({ type: "image_state" }, send);
    const state = sent[sent.length - 1] as { engines: Array<{ id: string; ops?: string[] }> };
    expect(state.engines.find((e) => e.id === "styler")?.ops).toContain("style");
    expect(state.engines.find((e) => e.id === "plain")?.ops).not.toContain("style");
  });
});

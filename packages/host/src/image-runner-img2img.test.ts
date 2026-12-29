import { testMedia } from "./media-test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageBenchLog } from "@iris/ledger";
import { FakeImageEngine, createImageRegistry } from "@iris/pool";
import { runImagePrompt, type ImageRunInput } from "./image-runner.js";
import { ImageStore } from "./image-store.js";

const mediaTest = testMedia();

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-i2i-"));
  const eng = new FakeImageEngine({ id: "i2i" });
  const registry = createImageRegistry();
  registry.add(eng);
  const base: ImageRunInput = {
    registry,
    store: new ImageStore(path.join(dir, "images"), { recipients: mediaTest.recipients }),
    bench: new ImageBenchLog(dir),
    threadId: "t1",
    prompt: "a red fox in snow",
    engine: "auto",
    mode: "safe",
    preset: "balanced",
    signal: new AbortController().signal,
    onProgress: () => undefined,
  };
  return { base, eng };
}

describe("runImagePrompt img2img", () => {
  it("sends the stored reference to the engine with the chosen strength", async () => {
    const { base, eng } = await setup();
    const first = await runImagePrompt({ ...base });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const id = first.receipts[0]!.id;
    const out = await runImagePrompt({
      ...base,
      op: "img2img",
      inputImageId: id,
      inputBytes: new Uint8Array([1, 2, 3]),
      strength: 0.3,
    });
    expect(out.ok).toBe(true);
    expect(eng.lastInput?.image).toEqual(new Uint8Array([1, 2, 3]));
    expect(eng.lastJob).toMatchObject({ op: "img2img", strength: 0.3, inputImageId: id });
  });

  it("refuses img2img without a reference image id", async () => {
    const { base } = await setup();
    const out = await runImagePrompt({ ...base, op: "img2img" });
    expect(out).toMatchObject({ ok: false, kind: "failed" });
  });

  it("does not pass a strength on a plain generate", async () => {
    const { base, eng } = await setup();
    await runImagePrompt({ ...base, strength: 0.3 });
    expect(eng.lastJob?.strength).toBeUndefined();
  });
});

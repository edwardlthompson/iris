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

async function setup(engines: FakeImageEngine[]): Promise<ImageRunInput> {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-style-"));
  const registry = createImageRegistry();
  for (const e of engines) registry.add(e);
  return {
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
}

const styler = () =>
  new FakeImageEngine({ id: "styler", info: { ops: ["generate", "img2img", "style"] } });

describe("runImagePrompt style reference", () => {
  it("hands a style-capable engine the stored reference, and no strength", async () => {
    const eng = styler();
    const base = await setup([eng]);
    const first = await runImagePrompt({ ...base });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const id = first.receipts[0]!.id;
    const out = await runImagePrompt({
      ...base,
      op: "style",
      inputImageId: id,
      inputBytes: new Uint8Array([1, 2, 3]),
      strength: 0.3,
    });
    expect(out.ok).toBe(true);
    expect(eng.lastInput?.image).toEqual(new Uint8Array([1, 2, 3]));
    expect(eng.lastJob).toMatchObject({ op: "style", inputImageId: id });
    expect(eng.lastJob?.strength).toBeUndefined();
  });

  it("refuses style without a reference image id", async () => {
    const base = await setup([styler()]);
    const out = await runImagePrompt({ ...base, op: "style" });
    expect(out).toMatchObject({ ok: false, kind: "failed" });
  });

  it("never sends style to an engine that does not declare it", async () => {
    const plain = new FakeImageEngine({ id: "plain" });
    const base = await setup([plain]);
    const first = await runImagePrompt({ ...base });
    if (!first.ok) throw new Error("the engine without style should still generate");
    const id = first.receipts[0]!.id;
    const out = await runImagePrompt({
      ...base,
      op: "style",
      inputImageId: id,
      inputBytes: new Uint8Array([1, 2, 3]),
    });
    expect(out).toMatchObject({ ok: false, kind: "no-engine" });
    expect(plain.runs).toBe(1);
  });
});

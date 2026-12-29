import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeImageEngine } from "@iris/pool";
import { createImageService } from "./image-service.js";
import { testMedia } from "./media-test-phone.js";

const mediaTest = testMedia();

/** A picture service on its own folder. Passing a folder reopens the settings saved there. */
async function service(engines: FakeImageEngine[], folder?: string) {
  const dir = folder ?? (await mkdtemp(path.join(tmpdir(), "iris-quality-")));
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
  return { dir, svc, sent, send };
}

describe("the quality chosen in the Media tab's Image settings", () => {
  it("reaches every picture job, and clearing it goes back to the engine's own default", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const { svc, send } = await service([eng]);
    await svc.handle({ type: "image_settings", quality: "medium" }, send);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    expect(eng.lastJob?.quality).toBe("medium");
    await svc.handle({ type: "image_settings", quality: null }, send);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    expect(eng.lastJob?.quality).toBeUndefined();
  });

  it("starts with no quality, so picture jobs keep the engine's own default", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const { svc, sent, send } = await service([eng]);
    await svc.handle({ type: "image_state" }, send);
    expect(sent.at(-1)?.quality).toBeNull();
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    expect(eng.lastJob?.quality).toBeUndefined();
  });

  it("is kept across a restart and reported in image_state", async () => {
    const first = await service([]);
    await first.svc.handle({ type: "image_settings", quality: "high" }, first.send);
    const again = await service([], first.dir);
    await again.svc.handle({ type: "image_state" }, again.send);
    expect(again.sent.at(-1)?.quality).toBe("high");
  });

  it("a quality change leaves Unrestricted as it was, and an Unrestricted change leaves the quality", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle({ type: "image_settings", unrestricted: true }, send);
    await svc.handle({ type: "image_settings", quality: "low" }, send);
    await svc.handle({ type: "image_state" }, send);
    expect(sent.at(-1)).toMatchObject({ unrestricted: true, quality: "low" });
    await svc.handle({ type: "image_settings", unrestricted: false }, send);
    await svc.handle({ type: "image_state" }, send);
    expect(sent.at(-1)).toMatchObject({ unrestricted: false, quality: "low" });
  });

  it("keeps the saved quality when the phone sends one the host does not know", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle({ type: "image_settings", quality: "medium" }, send);
    await svc.handle({ type: "image_settings", quality: "ultra" as never }, send);
    await svc.handle({ type: "image_state" }, send);
    expect(sent.at(-1)?.quality).toBe("medium");
  });

  it("ignores a quality in the saved settings file that the host does not know", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const { dir, svc, sent, send } = await service([eng]);
    await writeFile(
      path.join(dir, "image-settings.json"),
      JSON.stringify({ unrestricted: false, markedCloud: [], quality: "ultra" }),
      "utf8",
    );
    await svc.handle({ type: "image_state" }, send);
    expect(sent.at(-1)?.quality).toBeNull();
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    expect(eng.lastJob?.quality).toBeUndefined();
  });
});

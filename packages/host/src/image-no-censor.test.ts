import { testMedia } from "./media-test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeImageEngine } from "@iris/pool";
import { createImageService } from "./image-service.js";

/** A picture service whose only engines are the ones given, with no hardware probe. */
const mediaTest = testMedia();

async function service(engines: FakeImageEngine[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-nocensor-"));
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
  return { svc, sent, send };
}

describe("no content censor in Iris", () => {
  it("with the Unrestricted switch on, an ordinary prompt is made Unrestricted: the switch decides, not the prompt", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "comfyui" })]);
    await svc.handle({ type: "image_settings", unrestricted: true }, send);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a mountain at dawn" }, send);
    const done = sent.find((m) => m.type === "image_done") as {
      receipts: Array<{ contentMode: string }>;
    };
    expect(done.receipts[0]?.contentMode).toBe("unrestricted");
  });

  it("in Safe mode a model's refusal is the answer: its own words reach the phone and no other engine runs", async () => {
    const refusing = new FakeImageEngine({
      id: "comfyui",
      refuseWith: "Content policy violation: the model declined this prompt",
    });
    const backup = new FakeImageEngine({ id: "backup" });
    const { svc, sent, send } = await service([refusing, backup]);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a mountain at dawn" }, send);
    const error = sent.find((m) => m.type === "image_error") as { reason: string } | undefined;
    expect(error?.reason).toMatch(/the model declined this prompt/);
    expect(sent.some((m) => m.type === "image_done")).toBe(false);
    expect(backup.runs).toBe(0);
  });

  it("a text engine that Unrestricted mode may not use is not preferred over the uncensored-first order", async () => {
    const safeOnly = new FakeImageEngine({
      id: "cloud-safe",
      kind: "cloud",
      info: { contentModes: ["safe"] },
    });
    const local = new FakeImageEngine({ id: "comfyui" });
    const { svc, sent, send } = await service([safeOnly, local]);
    await svc.handle({ type: "image_settings", unrestricted: true }, send);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t",
        prompt: "a lake with the words OPEN HOUSE",
        preferEngine: "cloud-safe",
      },
      send,
    );
    const done = sent.find((m) => m.type === "image_done") as {
      receipts: Array<{ engineId: string }>;
    };
    expect(done.receipts[0]?.engineId).toBe("comfyui");
    expect(safeOnly.runs).toBe(0);
  });
});

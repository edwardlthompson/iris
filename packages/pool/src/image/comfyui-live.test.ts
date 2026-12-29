import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import { createComfyEngine } from "./comfyui.js";

// Runs against the ComfyUI on this PC, so it uses the GPU and makes a real picture. It is off unless IRIS_COMFY_LIVE=1,
// and it reads the ComfyUI folders from IRIS_COMFY_ROOT (default D:/ComfyUI) and the server from IRIS_COMFY_URL.
const live = process.env.IRIS_COMFY_LIVE === "1";
const root = process.env.IRIS_COMFY_ROOT ?? "D:/ComfyUI";
const base = process.env.IRIS_COMFY_URL ?? "http://127.0.0.1:8188";
/** The folders a picture could be written to. The check fails if any file in them is created or changed during a run. */
const FOLDERS = ["temp", "output", "input"];

/** Every file under the ComfyUI folders, with its size and modified time. */
function snapshot(): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const info = statSync(path);
      if (info.isDirectory()) walk(path);
      else files.set(path, `${info.size}:${info.mtimeMs}`);
    }
  };
  for (const folder of FOLDERS) walk(join(root, folder));
  return files;
}

/** A fast checkpoint ComfyUI has installed: a turbo model when there is one, otherwise the first listed. */
async function pickCheckpoint(): Promise<string> {
  const res = await fetch(`${base}/object_info/CheckpointLoaderSimple`);
  const info = (await res.json()) as {
    CheckpointLoaderSimple: { input: { required: { ckpt_name: [string[]] } } };
  };
  const names = info.CheckpointLoaderSimple.input.required.ckpt_name[0] ?? [];
  const pick = names.find((n) => /turbo/i.test(n)) ?? names[0];
  if (!pick) throw new Error("ComfyUI lists no checkpoint");
  return pick;
}

describe.runIf(live)("ComfyUI live feed on this PC", () => {
  it("makes a PNG over the live feed and leaves no file in ComfyUI's folders", async () => {
    const model = await pickCheckpoint();
    const before = snapshot();
    const engine = createComfyEngine({ id: "comfy-live", baseUrl: base });
    const job: ImageJob = {
      op: "generate",
      contentMode: "safe",
      prompt: "a red fox at dawn, photograph",
      width: 512,
      height: 512,
      count: 1,
      steps: 4,
      seed: 7,
      model,
    };
    const progress: Array<{ step: number; of: number }> = [];
    const result = await engine.run(job, (p) => progress.push(p), new AbortController().signal);
    const after = snapshot();

    const created = [...after.keys()].filter((k) => !before.has(k));
    const changed = [...after.keys()].filter(
      (k) => before.has(k) && before.get(k) !== after.get(k),
    );
    expect({ model: result.model, created, changed }).toEqual({ model, created: [], changed: [] });

    expect(result.images).toHaveLength(1);
    const bytes = result.images[0]!.bytes;
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(16)).toBe(512);
    expect(view.getUint32(20)).toBe(512);
    expect(progress.at(-1)).toEqual({ step: 4, of: 4 });
  }, 600_000);
});

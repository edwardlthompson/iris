import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import {
  FLUX_CLIP_VISION,
  FLUX_STYLE_MODEL,
  OUTPUT_NODE,
  img2imgGraph,
  styleGraph,
  txt2imgGraph,
} from "./comfyui.js";
import {
  buildAlphaCutoutGraph,
  buildOutpaintGraph,
  buildRelightGraph,
} from "./studio-v2-graphs.js";

// Every graph delivers its picture through SaveImageWebsocket, which sends it over the run's live feed. SaveImage and
// PreviewImage both write the picture into ComfyUI's output or temp folder first, so no graph may end in either.

const job: ImageJob = {
  prompt: "a red fox at dawn",
  count: 1,
  op: "generate",
  contentMode: "safe",
  width: 512,
  height: 512,
  steps: 4,
  seed: 7,
  negativePrompt: "",
};

type Node = { class_type: string; inputs: Record<string, unknown> };

function expectSocketOutput(graph: Record<string, unknown>): void {
  const nodes = graph as Record<string, Node>;
  expect(nodes[OUTPUT_NODE]).toEqual({
    class_type: "SaveImageWebsocket",
    inputs: { images: ["6", 0] },
  });
  const classes = Object.values(nodes).map((n) => n.class_type);
  expect(classes).not.toContain("SaveImage");
  expect(classes).not.toContain("PreviewImage");
}

describe("ComfyUI graphs keep pictures off the disk", () => {
  it("the txt2img graph delivers its picture through SaveImageWebsocket", () => {
    expectSocketOutput(txt2imgGraph(job, "model.safetensors"));
  });

  it("the txt2img graph keeps that output for a split Flux checkpoint", () => {
    expectSocketOutput(txt2imgGraph(job, "flux1-krea-dev_fp8_scaled.safetensors"));
  });

  it("the img2img graph delivers its picture through SaveImageWebsocket", () => {
    expectSocketOutput(
      img2imgGraph({ ...job, op: "img2img", strength: 0.5 }, "model.safetensors", "ref.png"),
    );
  });

  it("the style graph delivers its picture through SaveImageWebsocket", () => {
    expectSocketOutput(
      styleGraph({ ...job, op: "style" }, "flux1-dev-fp8.safetensors", "ref.png", {
        styleModel: FLUX_STYLE_MODEL,
        clipVision: FLUX_CLIP_VISION,
      }),
    );
  });
});

describe("studio graphs keep pictures off the disk", () => {
  it("outpaint, relight and alpha cutout each deliver through SaveImageWebsocket", () => {
    const graphs: Array<Record<string, Node>> = [
      buildOutpaintGraph({
        imageName: "in.png",
        checkpoint: "model.safetensors",
        prompt: "a fox on a beach",
        pad: { left: 64, top: 0, right: 64, bottom: 0 },
      }),
      buildRelightGraph("in.png", "warm sunset", "left"),
      buildAlphaCutoutGraph("in.png", "rmbg"),
      buildAlphaCutoutGraph("in.png", "layerdiffuse"),
    ];
    for (const graph of graphs) {
      const classes = Object.values(graph).map((n) => n.class_type);
      expect(classes).toContain("SaveImageWebsocket");
      expect(classes).not.toContain("SaveImage");
      expect(classes).not.toContain("PreviewImage");
    }
  });
});

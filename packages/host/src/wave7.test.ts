import { describe, expect, it } from "vitest";
import {
  buildAdetailerGraph,
  buildAlphaCutoutGraph,
  buildCameraMotionConfig,
  buildCaptionerGraph,
  buildControlNetPreprocessorNode,
  buildIdentityLockGraph,
  buildImageTo3dGraph,
  buildLoraTrainingConfig,
  buildMultiImageRefSpec,
  buildOutpaintGraph,
  buildRealtimeLcmConfig,
  buildRegionalPromptGraph,
  buildRelightGraph,
  computeAspectExtendPad,
  CONTROLNET_PREPROCESSORS,
  parseComfyWsEvent,
} from "@iris/pool";
import { buildTypographyPromptHint, ImageEditTree } from "./studio-v2.js";

describe("Wave 7 Studio v2 — all 17 workflows (#137–#153)", () => {
  it("E-011 (#137) regional boxes & E-012 (#138) WS events", () => {
    const g = buildRegionalPromptGraph(
      ["1", 1],
      [
        { prompt: "red cat", x: 0, y: 0, width: 512, height: 1024 },
        { prompt: "blue dog", x: 512, y: 0, width: 512, height: 1024 },
      ],
    );
    expect(g["301"]?.class_type).toBe("ConditioningSetArea");
    expect(g["305"]?.class_type).toBe("ConditioningCombine");
    expect(parseComfyWsEvent({ type: "progress", data: { value: 4, max: 20 } })).toEqual({
      kind: "progress",
      step: 4,
      max: 20,
    });
    expect(parseComfyWsEvent({ type: "executing", data: { node: null } })).toEqual({
      kind: "done",
    });
  });

  it("E-015 (#139) outpaint, E-017 (#140) edit tree, E-019 (#141) relight, E-020 (#142) extend", () => {
    const outp = buildOutpaintGraph({
      imageName: "a.png",
      checkpoint: "xl.safetensors",
      prompt: "sky",
      pad: { left: 128, top: 0, right: 128, bottom: 0 },
    });
    expect(outp["3"]?.class_type).toBe("ImagePadForOutpaint");
    const tree = new ImageEditTree();
    tree.add({ id: "n1", parentId: null, imageId: "i1", instruction: "base" });
    tree.add({ id: "n2", parentId: "n1", imageId: "i2", instruction: "add hat" });
    expect(tree.branchOf("n2").map((n) => n.imageId)).toEqual(["i1", "i2"]);
    expect(buildRelightGraph("a.png", "sunset", "left")["2"]?.class_type).toBe(
      "ICLightConditioning",
    );
    expect(computeAspectExtendPad(1024, 1024, "16:9")).toEqual({
      left: 398,
      right: 398,
      top: 0,
      bottom: 0,
    });
  });

  it("E-021..E-038 (#143–#153) refs, identity, LoRA, ControlNet, ADetailer, caption, alpha, typo, motion, 3D, LCM", () => {
    expect(
      buildMultiImageRefSpec([
        { imageId: "1", role: "subject" },
        { imageId: "2", role: "style" },
        { imageId: "3", role: "background" },
        { imageId: "4", role: "pose" },
        { imageId: "5", role: "object" },
        { imageId: "6", role: "object" },
      ]),
    ).toHaveLength(5);
    expect(buildIdentityLockGraph("face.png", "pulid")["2"]?.class_type).toBe("ApplyPulid");
    expect(
      buildLoraTrainingConfig({ datasetDir: "/ds", outputName: "my lora", baseModel: "sdxl" })
        .outputName,
    ).toBe("my_lora");
    expect(CONTROLNET_PREPROCESSORS).toHaveLength(6);
    expect(buildControlNetPreprocessorNode("canny", ["1", 0]).class_type).toBe(
      "CannyEdgePreprocessor",
    );
    expect(buildAdetailerGraph(["1", 0], "impact").class_type).toBe("FaceDetailer");
    expect(buildCaptionerGraph("x.png", "florence2")["2"]?.class_type).toBe("Florence2Run");
    expect(buildAlphaCutoutGraph("x.png", "rmbg")["2"]?.class_type).toBe("RMBG");
    expect(buildTypographyPromptHint([{ text: "OPEN", xPct: 50, yPct: 20, size: "lg" }])).toContain(
      'exact text "OPEN"',
    );
    expect(
      buildCameraMotionConfig({ prompt: "waves", zoom: 1.2, lipSyncAudioPath: "v.wav" })
        .lipSyncAudioPath,
    ).toBe("v.wav");
    expect(buildImageTo3dGraph("obj.png", "trellis")["2"]?.class_type).toBe("TrellisImageTo3D");
    expect(buildRealtimeLcmConfig({ model: "sdxl-turbo" }).taesdPreview).toBe(true);
  });
});

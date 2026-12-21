/**
 * Studio v2 ComfyUI node-graph builders & helpers (BUILD_PLAN #137–#153, RL-9).
 * Covers regional boxes (E-011), WS previews (E-012), outpainting (E-015), relighting (E-019),
 * aspect-ratio extend (E-020), multi-image role refs (E-021), identity lock (E-022),
 * ControlNet suite (E-027), ADetailer (E-028), reverse-prompt captioner (E-030),
 * LayerDiffuse/RMBG alpha (E-032), Image-to-3D (E-037), and live LCM config (E-038).
 */
export type RegionalBox = {
  prompt: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strength?: number;
};

export function buildRegionalPromptGraph(
  clipRef: [string, number],
  boxes: RegionalBox[],
  startNodeId = 300,
): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const nodes: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {};
  let prevRef: [string, number] | null = null;
  boxes.slice(0, 6).forEach((box, i) => {
    const encId = String(startNodeId + i * 3);
    const areaId = String(startNodeId + i * 3 + 1);
    const combId = String(startNodeId + i * 3 + 2);
    nodes[encId] = { class_type: "CLIPTextEncode", inputs: { text: box.prompt, clip: clipRef } };
    nodes[areaId] = {
      class_type: "ConditioningSetArea",
      inputs: {
        conditioning: [encId, 0],
        width: Math.max(64, Math.round(box.width)),
        height: Math.max(64, Math.round(box.height)),
        x: Math.max(0, Math.round(box.x)),
        y: Math.max(0, Math.round(box.y)),
        strength: box.strength ?? 1.0,
      },
    };
    if (prevRef) {
      nodes[combId] = {
        class_type: "ConditioningCombine",
        inputs: { conditioning_1: prevRef, conditioning_2: [areaId, 0] },
      };
      prevRef = [combId, 0];
    } else {
      prevRef = [areaId, 0];
    }
  });
  return nodes;
}

export function parseComfyWsEvent(raw: string | Record<string, unknown>): {
  kind: "progress" | "executing" | "preview" | "done" | "other";
  step?: number;
  max?: number;
  node?: string;
} {
  const msg = (typeof raw === "string" ? JSON.parse(raw) : raw) as {
    type?: string;
    data?: { value?: number; max?: number; node?: string | null };
  };
  if (msg.type === "progress") {
    return { kind: "progress", step: msg.data?.value ?? 0, max: msg.data?.max ?? 0 };
  }
  if (msg.type === "executing") {
    if (!msg.data?.node) return { kind: "done" };
    return { kind: "executing", node: msg.data.node };
  }
  if (msg.type === "b_preview") return { kind: "preview" };
  return { kind: "other" };
}

export function buildOutpaintGraph(opts: {
  imageName: string;
  checkpoint: string;
  prompt: string;
  pad: { left: number; top: number; right: number; bottom: number; feathering?: number };
}): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  return {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: opts.checkpoint } },
    "2": { class_type: "LoadImage", inputs: { image: opts.imageName } },
    "3": {
      class_type: "ImagePadForOutpaint",
      inputs: {
        image: ["2", 0],
        left: Math.max(0, Math.round(opts.pad.left)),
        top: Math.max(0, Math.round(opts.pad.top)),
        right: Math.max(0, Math.round(opts.pad.right)),
        bottom: Math.max(0, Math.round(opts.pad.bottom)),
        feathering: opts.pad.feathering ?? 40,
      },
    },
    "4": {
      class_type: "VAEEncodeForInpaint",
      inputs: { pixels: ["3", 0], vae: ["1", 2], mask: ["3", 1], grow_mask_by: 6 },
    },
    "5": { class_type: "CLIPTextEncode", inputs: { text: opts.prompt, clip: ["1", 1] } },
    "6": { class_type: "CLIPTextEncode", inputs: { text: "", clip: ["1", 1] } },
    "7": {
      class_type: "KSampler",
      inputs: {
        model: ["1", 0],
        positive: ["5", 0],
        negative: ["6", 0],
        latent_image: ["4", 0],
        seed: 0,
        steps: 20,
        cfg: 1,
        sampler_name: "euler",
        scheduler: "simple",
        denoise: 1,
      },
    },
    "8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["1", 2] } },
    "9": {
      class_type: "SaveImage",
      inputs: { images: ["8", 0], filename_prefix: "iris_outpaint" },
    },
  };
}

export function computeAspectExtendPad(
  width: number,
  height: number,
  targetRatio: "16:9" | "9:16" | "21:9" | "4:3",
): { left: number; top: number; right: number; bottom: number } {
  const ratioMap = { "16:9": 16 / 9, "9:16": 9 / 16, "21:9": 21 / 9, "4:3": 4 / 3 };
  const target = ratioMap[targetRatio];
  const cur = width / Math.max(1, height);
  if (target > cur) {
    const newW = Math.round(height * target);
    const padX = Math.max(0, Math.round((newW - width) / 2));
    return { left: padX, right: padX, top: 0, bottom: 0 };
  }
  const newH = Math.round(width / target);
  const padY = Math.max(0, Math.round((newH - height) / 2));
  return { left: 0, right: 0, top: padY, bottom: padY };
}

export const CONTROLNET_PREPROCESSORS = [
  "canny",
  "depth",
  "openpose",
  "scribble",
  "lineart",
  "tile",
] as const;

export function buildControlNetPreprocessorNode(
  kind: (typeof CONTROLNET_PREPROCESSORS)[number],
  imageRef: [string, number],
): { class_type: string; inputs: Record<string, unknown> } {
  const map: Record<(typeof CONTROLNET_PREPROCESSORS)[number], string> = {
    canny: "CannyEdgePreprocessor",
    depth: "DepthAnythingV2Preprocessor",
    openpose: "DWPreprocessor",
    scribble: "ScribblePreprocessor",
    lineart: "LineArtPreprocessor",
    tile: "TilePreprocessor",
  };
  return { class_type: map[kind], inputs: { image: imageRef } };
}

export function buildRelightGraph(
  imageName: string,
  prompt: string,
  lightDir: "left" | "right" | "top" | "ambient",
) {
  return {
    "1": { class_type: "LoadImage", inputs: { image: imageName } },
    "2": {
      class_type: "ICLightConditioning",
      inputs: { image: ["1", 0], prompt, direction: lightDir },
    },
    "3": { class_type: "SaveImage", inputs: { images: ["2", 0], filename_prefix: "iris_relight" } },
  };
}

export function buildIdentityLockGraph(
  imageName: string,
  mode: "faceid" | "pulid" | "instantid",
  weight = 0.8,
) {
  const cls =
    mode === "pulid" ? "ApplyPulid" : mode === "instantid" ? "ApplyInstantID" : "IPAdapterFaceID";
  return {
    "1": { class_type: "LoadImage", inputs: { image: imageName } },
    "2": { class_type: cls, inputs: { image: ["1", 0], weight: Math.max(0, Math.min(1, weight)) } },
  };
}

export function buildAdetailerGraph(
  imageRef: [string, number],
  engine: "gfpgan" | "codeformer" | "impact",
) {
  const cls =
    engine === "codeformer"
      ? "CodeFormerFaceRestore"
      : engine === "gfpgan"
        ? "GFPGANFaceRestore"
        : "FaceDetailer";
  return { class_type: cls, inputs: { image: imageRef } };
}

export function buildCaptionerGraph(imageName: string, engine: "florence2" | "wd14") {
  return {
    "1": { class_type: "LoadImage", inputs: { image: imageName } },
    "2": {
      class_type: engine === "florence2" ? "Florence2Run" : "WD14Tagger|pysssss",
      inputs: { image: ["1", 0] },
    },
  };
}

export function buildAlphaCutoutGraph(imageName: string, engine: "layerdiffuse" | "rmbg") {
  return {
    "1": { class_type: "LoadImage", inputs: { image: imageName } },
    "2": {
      class_type: engine === "layerdiffuse" ? "LayeredDiffusionDecodeRGBA" : "RMBG",
      inputs: { image: ["1", 0] },
    },
    "3": { class_type: "SaveImage", inputs: { images: ["2", 0], filename_prefix: "iris_alpha" } },
  };
}

export function buildImageTo3dGraph(imageName: string, engine: "trellis" | "hunyuan3d") {
  return {
    "1": { class_type: "LoadImage", inputs: { image: imageName } },
    "2": {
      class_type: engine === "trellis" ? "TrellisImageTo3D" : "Hunyuan3DMeshGenerator",
      inputs: { image: ["1", 0], export_pbr: true },
    },
  };
}

export function buildMultiImageRefSpec(
  refs: Array<{
    imageId: string;
    role: "subject" | "style" | "background" | "pose" | "object";
    weight?: number;
  }>,
) {
  return refs.slice(0, 5).map((r) => ({
    imageId: r.imageId,
    role: r.role,
    weight: Math.max(0.1, Math.min(1.5, r.weight ?? 0.85)),
  }));
}

export function buildLoraTrainingConfig(opts: {
  datasetDir: string;
  outputName: string;
  baseModel: string;
  steps?: number;
  rank?: number;
  lr?: number;
}) {
  return {
    datasetDir: opts.datasetDir,
    outputName: opts.outputName.replace(/[^A-Za-z0-9_-]/g, "_"),
    baseModel: opts.baseModel,
    maxTrainSteps: Math.max(100, opts.steps ?? 1200),
    networkDim: Math.max(4, Math.min(128, opts.rank ?? 32)),
    learningRate: opts.lr ?? 1e-4,
    resolution: 1024,
    mixedPrecision: "bf16",
  };
}

export function buildCameraMotionConfig(opts: {
  prompt: string;
  panX?: number;
  panY?: number;
  zoom?: number;
  lipSyncAudioPath?: string;
}) {
  return {
    prompt: opts.prompt,
    camera: { panX: opts.panX ?? 0, panY: opts.panY ?? 0, zoom: opts.zoom ?? 1.0 },
    ...(opts.lipSyncAudioPath ? { lipSyncAudioPath: opts.lipSyncAudioPath } : {}),
  };
}

export function buildRealtimeLcmConfig(opts: { model: string; steps?: number; wsUrl?: string }) {
  return {
    model: opts.model,
    steps: Math.max(1, Math.min(8, opts.steps ?? 4)),
    cfg: 1.0,
    wsUrl: opts.wsUrl ?? "ws://127.0.0.1:8188/ws",
    taesdPreview: true,
  };
}

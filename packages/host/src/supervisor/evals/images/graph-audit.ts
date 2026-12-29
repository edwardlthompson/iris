import {
  buildAdetailerGraph,
  buildAlphaCutoutGraph,
  buildCaptionerGraph,
  buildControlNetPreprocessorNode,
  buildIdentityLockGraph,
  buildOutpaintGraph,
  buildRegionalPromptGraph,
  buildRelightGraph,
  buildImageTo3dGraph,
  img2imgGraph,
  txt2imgGraph,
} from "@iris/pool";
import { buildVideoMotionConfig } from "../../../image-studio-pro.js";

export type GraphIssue = {
  graph: string;
  severity: "error" | "missing_node";
  detail: string;
};

export interface GraphAuditReport {
  totalGraphs: number;
  structuralErrors: GraphIssue[];
  missingCustomNodes: GraphIssue[];
  coreGraphsOk: boolean;
}

type NodeMap = Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;

const LATENT_PRODUCERS = new Set([
  "VAEEncode",
  "VAEEncodeForInpaint",
  "EmptyLatentImage",
  "EmptyLTXVLatentVideo",
  "KSampler",
]);

function checkNodeGraph(
  name: string,
  graph: NodeMap,
  objectInfo: Record<string, unknown> | null,
): GraphIssue[] {
  const issues: GraphIssue[] = [];
  for (const [id, node] of Object.entries(graph)) {
    const cls = node?.class_type ?? "";
    const inputs = node?.inputs ?? {};
    if (!cls) {
      issues.push({ graph: name, severity: "error", detail: `node ${id} missing class_type` });
      continue;
    }
    if (objectInfo && !(cls in objectInfo)) {
      issues.push({
        graph: name,
        severity: "missing_node",
        detail: `node ${id} uses "${cls}" (not installed in live ComfyUI /object_info)`,
      });
    }
    for (const [k, v] of Object.entries(inputs)) {
      if (
        Array.isArray(v) &&
        v.length === 2 &&
        typeof v[0] === "string" &&
        typeof v[1] === "number"
      ) {
        const refId = v[0];
        if (!(refId in graph)) {
          issues.push({
            graph: name,
            severity: "error",
            detail: `node ${id}.${k} references missing node "${refId}"`,
          });
        }
      }
    }
    if (
      (cls === "SaveImage" ||
        cls === "PreviewImage" ||
        cls === "SaveImageWebsocket" ||
        cls === "SaveAnimatedWEBP") &&
      Array.isArray(inputs.images)
    ) {
      const src = graph[String(inputs.images[0])];
      if (src?.class_type && LATENT_PRODUCERS.has(src.class_type)) {
        issues.push({
          graph: name,
          severity: "error",
          detail: `${cls} (${id}) receives LATENT output directly from ${src.class_type} (${inputs.images[0]}) — missing KSampler/VAEDecode`,
        });
      }
    }
    if (cls === "CLIPTextEncode" && Array.isArray(inputs.clip)) {
      const src = graph[String(inputs.clip[0])];
      if (src?.class_type === "UNETLoader") {
        issues.push({
          graph: name,
          severity: "error",
          detail: `CLIPTextEncode (${id}) wires clip to UNETLoader (${inputs.clip[0]}) — needs CLIPLoader`,
        });
      }
    }
    if (cls === "KSampler") {
      const pos = JSON.stringify(inputs.positive);
      const neg = JSON.stringify(inputs.negative);
      if (pos && neg && pos === neg) {
        issues.push({
          graph: name,
          severity: "error",
          detail: `KSampler (${id}) wires positive and negative to the exact same node ${pos}`,
        });
      }
    }
  }
  return issues;
}

export function auditAllImageGraphs(
  checkpoint: string,
  objectInfo: Record<string, unknown> | null,
): GraphAuditReport {
  const baseJob = {
    op: "generate" as const,
    contentMode: "safe" as const,
    prompt: "a brass compass on a map",
    width: 512,
    height: 512,
    count: 1,
    seed: 123,
  };
  const graphs: Array<[string, NodeMap, boolean]> = [
    ["core:txt2img", txt2imgGraph(baseJob, checkpoint) as NodeMap, true],
    [
      "core:txt2img+lora",
      txt2imgGraph(
        { ...baseJob, loras: [{ name: "x.safetensors", weight: 0.7 }] },
        checkpoint,
      ) as NodeMap,
      false,
    ],
    [
      "core:txt2img+seamless",
      txt2imgGraph({ ...baseJob, seamlessTile: true }, checkpoint) as NodeMap,
      false,
    ],
    ["core:img2img", img2imgGraph(baseJob, checkpoint, "in.png") as NodeMap, true],
    [
      "v2:regional",
      {
        "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: checkpoint } },
        ...buildRegionalPromptGraph(
          ["1", 1],
          [
            { prompt: "red ball", x: 0, y: 0, width: 256, height: 512 },
            { prompt: "blue cube", x: 256, y: 0, width: 256, height: 512 },
          ],
        ),
      },
      true,
    ],
    [
      "v2:outpaint",
      buildOutpaintGraph({
        imageName: "in.png",
        checkpoint,
        prompt: "forest background",
        pad: { left: 64, top: 0, right: 64, bottom: 0 },
      }),
      true,
    ],
    ["v2:relight", buildRelightGraph("in.png", "warm sunset", "left"), false],
    ["v2:identity_pulid", buildIdentityLockGraph("in.png", "pulid"), false],
    ["v2:identity_faceid", buildIdentityLockGraph("in.png", "faceid"), false],
    [
      "v2:adetailer_impact",
      {
        "1": { class_type: "LoadImage", inputs: { image: "in.png" } },
        "2": buildAdetailerGraph(["1", 0], "impact"),
      },
      false,
    ],
    ["v2:captioner_florence2", buildCaptionerGraph("in.png", "florence2"), false],
    ["v2:alpha_rmbg", buildAlphaCutoutGraph("in.png", "rmbg"), false],
    ["v2:img23d_trellis", buildImageTo3dGraph("in.png", "trellis"), false],
    [
      "v2:controlnet_canny",
      {
        "1": { class_type: "LoadImage", inputs: { image: "in.png" } },
        "2": buildControlNetPreprocessorNode("canny", ["1", 0]),
      },
      false,
    ],
    [
      "v2:video_ltx",
      buildVideoMotionConfig({ prompt: "ocean wave", engine: "ltx" }).workflow as NodeMap,
      false,
    ],
    [
      "v2:video_wan21",
      buildVideoMotionConfig({ prompt: "ocean wave", engine: "wan21" }).workflow as NodeMap,
      false,
    ],
  ];

  const structuralErrors: GraphIssue[] = [];
  const missingCustomNodes: GraphIssue[] = [];
  let coreGraphsOk = true;
  for (const [name, g, isCore] of graphs) {
    const found = checkNodeGraph(name, g, objectInfo);
    for (const iss of found) {
      if (iss.severity === "error") {
        structuralErrors.push(iss);
        if (isCore) coreGraphsOk = false;
      } else {
        missingCustomNodes.push(iss);
        if (isCore) coreGraphsOk = false;
      }
    }
  }
  return {
    totalGraphs: graphs.length,
    structuralErrors,
    missingCustomNodes,
    coreGraphsOk,
  };
}

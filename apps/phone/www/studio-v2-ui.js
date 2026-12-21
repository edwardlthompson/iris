/**
 * Studio v2 advanced workflow catalog UI (#137–#153, RL-9).
 */
export const STUDIO_V2_FEATURES = [
  { id: "E-011", row: "#137", label: "Regional Prompt Boxes" },
  { id: "E-012", row: "#138", label: "Live ComfyUI WS Step Previews" },
  { id: "E-015", row: "#139", label: "Generative Outpaint / Expand" },
  { id: "E-017", row: "#140", label: "Edit History Tree" },
  { id: "E-019", row: "#141", label: "IC-Light Relighting" },
  { id: "E-020", row: "#142", label: "Aspect-Ratio Extend (1:1 → 16:9 / 9:16)" },
  { id: "E-021", row: "#143", label: "5-Image Role-Tagged Refs" },
  { id: "E-022", row: "#144", label: "Identity Lock (FaceID / PuLID / InstantID)" },
  { id: "E-025", row: "#145", label: "Local LoRA / DreamBooth Training" },
  { id: "E-027", row: "#146", label: "ControlNet Preprocessor Suite" },
  { id: "E-028", row: "#147", label: "ADetailer / Face Restore" },
  { id: "E-030", row: "#148", label: "Reverse-Prompt VLM Captioner" },
  { id: "E-032", row: "#149", label: "LayerDiffuse / RMBG Native Alpha" },
  { id: "E-034", row: "#150", label: "Typography Layout Wireframe" },
  { id: "E-036", row: "#151", label: "Motion Brush / Camera Pan / Lip-Sync" },
  { id: "E-037", row: "#152", label: "Image-to-3D Mesh / PBR Export" },
  { id: "E-038", row: "#153", label: "Real-Time LCM Live-Sketch WS" },
];

export function renderStudioV2CatalogHtml() {
  const rows = STUDIO_V2_FEATURES.map(
    (f) =>
      `<div style="display:flex;justify-content:space-between;padding:6px 8px;border:1px solid var(--border,#334);border-radius:8px;margin:4px 0">` +
      `<span><b>${f.label}</b> <small class="hint">${f.id} · ${f.row}</small></span><span class="hint">Ready</span></div>`,
  ).join("");
  return `<h3>🎨 Studio v2 Workflows</h3><div style="max-height:55vh;overflow:auto">${rows}</div>`;
}

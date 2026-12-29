// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { studioDrawerHtml } from "../www/image-studio-ui.js";
import { GALLERY_MENU_ACTIONS } from "../www/images-gallery-menu.js";
import {
  buildCreativeUpscalePayload,
  detectTypographyRoute,
  enhanceImagePrompt,
} from "../../../packages/host/src/image-studio-pro.js";

describe("Sprint E (Image generator)", () => {
  it("E-022, E-026..E-034, E-048..E-062: studioDrawerHtml exposes all Pro Studio controls", () => {
    const html = studioDrawerHtml();
    expect(html).toContain('id="stLockSeed"');
    expect(html).toContain('id="stStyle"');
    expect(html).toContain('id="stEnhanceBtn"');
    expect(html).toContain('id="stPalette"');
    expect(html).toContain('id="stTile"');
    expect(html).toContain('id="stLora"');
    expect(html).toContain('id="stCanvasBtn"');
    expect(html).toContain('id="stUpscaleBtn"');
    expect(html).toContain('id="stComfyImportBtn"');
    expect(html).toContain('id="stCivitaiBtn"');
    expect(html).toContain('id="stSampler"');
    expect(html).toContain('id="stScheduler"');
    expect(html).toContain('id="stCfg"');
  });

  it("E-046, E-057..E-071: gallery menu exposes fav, copySettings, compare and metadata; no export of a sealed picture", () => {
    const ids = GALLERY_MENU_ACTIONS.map((a) => a.id);
    expect(ids).toContain("fav");
    expect(ids).toContain("copySettings");
    expect(ids).toContain("compare");
    expect(ids).toContain("metadata");
    // Remove BG and Export SVG wrote the picture out in clear, and Save did too: a sealed picture is never written out.
    expect(ids).not.toContain("removeBg");
    expect(ids).not.toContain("exportSvg");
    expect(ids).not.toContain("save");
  });

  it("E-026..E-028, E-050: prompt enhancer, typography routing, and creative upscale payload work", () => {
    const out = enhanceImagePrompt('a neon sign reading "OPEN"', "cinematic");
    expect(out).toContain("anamorphic");
    const typo = detectTypographyRoute('a poster with "OPEN"');
    expect(typo.hasText).toBe(true);
    // The typography route recommends the text engine, GPT Image 2 on Venice (image-studio-pro.ts).
    expect(typo.recommendedModel).toBe("venice-gpt-image-2");
    const up = buildCreativeUpscalePayload({
      imageId: "img-1",
      creativity: 0.5,
      hdr: 0.4,
      resemblance: 0.8,
    });
    expect(up.denoisingStrength).toBe(0.5);
  });

  it("E-044: gridActionsHtml renders U1-U4 and V1-V4 buttons for batches", async () => {
    const { gridActionsHtml } = await import("../www/images-gallery-menu.js");
    const html = gridActionsHtml([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }]);
    expect(html).toContain('data-grid-u="a">U1<');
    expect(html).toContain('data-grid-v="d">V4<');
  });
});

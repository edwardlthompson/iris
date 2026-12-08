import { describe, expect, it } from "vitest";
import {
  buildAudioGenSpec,
  buildCreativeUpscalePayload,
  buildVideoMotionConfig,
  detectTypographyRoute,
  enhanceImagePrompt,
} from "./image-studio-pro.js";

describe("P3 batch 2 image/video/audio studio", () => {
  it("enhances prompts, detects typography routing, and builds upscale/video/audio configs", () => {
    expect(enhanceImagePrompt("neon fox", "cinematic")).toContain("anamorphic lens flare");
    expect(detectTypographyRoute('poster saying "IRIS AI"').recommendedModel).toBe(
      "openai/gpt-image-1",
    );
    expect(detectTypographyRoute("mountain lake").hasText).toBe(false);

    const up = buildCreativeUpscalePayload({
      imageId: "img1",
      creativity: 0.4,
      hdr: 0.3,
      resemblance: 0.8,
    });
    expect(up.denoisingStrength).toBe(0.4);
    expect(up.controlWeight).toBe(0.8);

    const vid = buildVideoMotionConfig({ cameraPan: "right", durationSec: 5 });
    expect(vid.frames).toBe(80);
    expect(vid.cameraPan).toBe("right");

    const aud = buildAudioGenSpec({ mode: "voice_clone", prompt: "Hello Iris" });
    expect(aud.commandHint).toContain("xtts");
  });
});

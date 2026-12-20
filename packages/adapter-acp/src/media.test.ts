import { describe, expect, it } from "vitest";
import { decodedBytes, mediaPromptBlocks, type AcpMedia } from "./media.js";

const audio: AcpMedia = { name: "note.ogg", mimeType: "audio/ogg", dataBase64: "QUJD" };
const pdf: AcpMedia = { name: "spec.pdf", mimeType: "application/PDF", dataBase64: "JVBER" };
const clip: AcpMedia = { name: "clip.mp4", mimeType: "video/mp4", dataBase64: "AAAA" };

describe("decodedBytes", () => {
  it("counts the bytes a base64 string decodes to, padding included", () => {
    expect(decodedBytes("QUJD")).toBe(3);
    expect(decodedBytes("QUI=")).toBe(2);
    expect(decodedBytes("QQ==")).toBe(1);
  });
});

describe("mediaPromptBlocks", () => {
  it("sends audio inline and video and PDF as embedded resources when the agent accepts audio", () => {
    const { blocks, skipped } = mediaPromptBlocks([audio, pdf, clip], { audio: true });
    expect(skipped).toEqual([]);
    expect(blocks).toEqual([
      { type: "audio", data: "QUJD", mimeType: "audio/ogg" },
      {
        type: "resource",
        resource: {
          uri: "iris-attachment:///spec.pdf",
          mimeType: "application/pdf",
          blob: "JVBER",
        },
      },
      {
        type: "resource",
        resource: { uri: "iris-attachment:///clip.mp4", mimeType: "video/mp4", blob: "AAAA" },
      },
    ]);
  });

  it("sends nothing and reports every file when the agent advertises no prompt capabilities", () => {
    expect(mediaPromptBlocks([audio, pdf], null)).toEqual({
      blocks: [],
      skipped: ["note.ogg", "spec.pdf"],
    });
  });

  it("sends embedded resources when only embeddedContext is advertised, but not audio", () => {
    const { blocks, skipped } = mediaPromptBlocks([audio, pdf], { embeddedContext: true });
    expect(blocks.map((b) => b.type)).toEqual(["resource"]);
    expect(skipped).toEqual(["note.ogg"]);
  });

  it("reports a file type it does not know as skipped, without failing the others", () => {
    const image: AcpMedia = { name: "a.png", mimeType: "image/png", dataBase64: "AAAA" };
    const { blocks, skipped } = mediaPromptBlocks([image, audio], { audio: true });
    expect(blocks).toHaveLength(1);
    expect(skipped).toEqual(["a.png"]);
  });
});

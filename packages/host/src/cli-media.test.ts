import { describe, expect, it } from "vitest";
import { cliMediaFromPrompt } from "./cli-media.js";

// A base64 string that decodes to exactly `bytes` bytes, with the padding real base64 uses.
const base64Of = (bytes: number): string => {
  const chars = Math.ceil(bytes / 3) * 4;
  const pad = (chars / 4) * 3 - bytes;
  return "A".repeat(chars - pad) + "=".repeat(pad);
};
const MIB = 1024 * 1024;

describe("cliMediaFromPrompt", () => {
  const pdf = { data: "JVBER", name: "spec.pdf", type: "application/pdf" };
  const audio = { data: "QUJD", name: "memo.ogg", type: "audio/ogg" };

  it("sends audio, video and PDF to the Antigravity leg", () => {
    const out = cliMediaFromPrompt("antigravity", [
      pdf,
      audio,
      { data: "AAAA", name: "clip.mp4", type: "video/mp4" },
    ]);
    expect(out.tooLarge).toBeNull();
    expect(out.media.map((m) => [m.name, m.mimeType])).toEqual([
      ["spec.pdf", "application/pdf"],
      ["memo.ogg", "audio/ogg"],
      ["clip.mp4", "video/mp4"],
    ]);
  });

  it("gives no files to any other leg", () => {
    expect(cliMediaFromPrompt("codex", [pdf]).media).toEqual([]);
    expect(cliMediaFromPrompt("cursor", [audio]).media).toEqual([]);
  });

  it("leaves images on the chat path, not in the media list", () => {
    const out = cliMediaFromPrompt("antigravity", [
      { data: "AAAA", name: "a.png", type: "image/png" },
    ]);
    expect(out).toEqual({ media: [], tooLarge: null });
  });

  it("refuses the whole prompt when one file is over 8 MiB, before anything is sent", () => {
    const big = { data: base64Of(8 * MIB + 1), name: "big film.mp4", type: "video/mp4" };
    const out = cliMediaFromPrompt("antigravity", [audio, big]);
    expect(out.media).toEqual([]);
    expect(out.tooLarge).toMatch(/^big_film\.mp4 is over 8 MiB/);
  });

  it("accepts a file of exactly 8 MiB", () => {
    const edge = { data: base64Of(8 * MIB), name: "edge.pdf", type: "application/pdf" };
    expect(cliMediaFromPrompt("antigravity", [edge]).tooLarge).toBeNull();
  });
});

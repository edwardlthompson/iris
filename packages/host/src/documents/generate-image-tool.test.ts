import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BotAttachment } from "../bot-threads.js";
import { runGenerateImageTool } from "./generate-image-tool.js";
import { readDocumentFile } from "./store.js";

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("runGenerateImageTool", () => {
  let prevHome: string | undefined;
  let home: string;

  beforeEach(() => {
    prevHome = process.env.IRIS_HOME;
    home = mkdtempSync(join(tmpdir(), "iris-bot-img-"));
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(home, { recursive: true, force: true });
  });

  it("rejects empty prompts", async () => {
    const documents: BotAttachment[] = [];
    const res = await runGenerateImageTool({ prompt: "   " }, { ownerId: "b1", documents });
    expect(res).toMatch(/Provide a visual prompt/i);
    expect(documents).toHaveLength(0);
  });

  it("saves the generated image as a BotAttachment and stores the bytes", async () => {
    const documents: BotAttachment[] = [];
    const res = await runGenerateImageTool(
      { prompt: "Iris logo", filename: "iris-logo" },
      { ownerId: "b1", documents },
      { generate: async () => ({ ok: true, base64: TINY_PNG_B64 }) },
    );
    expect(res).toContain("Generated image iris-logo.png");
    expect(documents).toHaveLength(1);
    expect(documents[0]?.mime).toBe("image/png");
    expect(documents[0]?.filename).toBe("iris-logo.png");
    const saved = readDocumentFile("b1", documents[0]!.id, "png");
    expect(saved?.toString("base64")).toBe(TINY_PNG_B64);
  });

  it("asks for the text engine when the prompt has quoted typography", async () => {
    const asked: Array<Record<string, unknown>> = [];
    await runGenerateImageTool(
      { prompt: 'a poster saying "OPEN"' },
      { ownerId: "b1", documents: [] },
      {
        generate: async (opts) => {
          asked.push({ ...opts });
          return { ok: true, base64: TINY_PNG_B64 };
        },
      },
    );
    expect(asked[0]).toMatchObject({ preferEngine: "venice-gpt-image-2" });
  });

  it("asks for no particular engine for an ordinary prompt", async () => {
    const asked: Array<Record<string, unknown>> = [];
    await runGenerateImageTool(
      { prompt: "a mountain lake at dawn" },
      { ownerId: "b1", documents: [] },
      {
        generate: async (opts) => {
          asked.push({ ...opts });
          return { ok: true, base64: TINY_PNG_B64 };
        },
      },
    );
    expect(asked[0]).not.toHaveProperty("preferEngine");
  });
});

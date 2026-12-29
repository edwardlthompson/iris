import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runGenerateImageTool } from "./generate-image-tool.js";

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
    const res = await runGenerateImageTool({ prompt: "   " }, { ownerId: "b1" });
    expect(res).toMatch(/Provide a visual prompt/i);
  });

  it("tells the agent the picture's id and that it stays sealed: no bytes, no attachment", async () => {
    const res = await runGenerateImageTool(
      { prompt: "Iris logo", filename: "iris-logo" },
      { ownerId: "b1" },
      { generate: async () => ({ ok: true, id: "img-abc123" }) },
    );
    expect(res).toContain("img-abc123");
    expect(res).toMatch(/sealed to the user's paired devices/);
    expect(res).toMatch(/not attached to this reply/);
    // A picture's bytes are long base64 runs. None may reach the agent.
    expect(res).not.toMatch(/[A-Za-z0-9+/=]{60,}/);
  });

  it("reports a refusal from the service as text, and attaches nothing", async () => {
    const res = await runGenerateImageTool(
      { prompt: "a lake" },
      { ownerId: "b1" },
      {
        generate: async () => ({
          ok: false,
          reason:
            "Pair your phone first: pictures are sealed to a paired device, and none has a key yet.",
        }),
      },
    );
    expect(res).toBe(
      "Could not generate image: Pair your phone first: pictures are sealed to a paired device, and none has a key yet.",
    );
  });

  it("asks for the text engine when the prompt has quoted typography", async () => {
    const asked: Array<Record<string, unknown>> = [];
    await runGenerateImageTool(
      { prompt: 'a poster saying "OPEN"' },
      { ownerId: "b1" },
      {
        generate: async (opts) => {
          asked.push({ ...opts });
          return { ok: true, id: "img-1" };
        },
      },
    );
    expect(asked[0]).toMatchObject({ preferEngine: "venice-gpt-image-2" });
  });

  it("asks for no particular engine for an ordinary prompt", async () => {
    const asked: Array<Record<string, unknown>> = [];
    await runGenerateImageTool(
      { prompt: "a mountain lake at dawn" },
      { ownerId: "b1" },
      {
        generate: async (opts) => {
          asked.push({ ...opts });
          return { ok: true, id: "img-2" };
        },
      },
    );
    expect(asked[0]).not.toHaveProperty("preferEngine");
  });
});

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { startAcpTurn, type AcpTurnOptions } from "./turn.js";
import type { AcpLaunch } from "./spawn.js";
import type { AcpMedia } from "./media.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "fixtures", "fake-acp-agent.mjs");

function launch(env: Record<string, string> = {}): AcpLaunch {
  return {
    command: process.execPath,
    args: [fakeAgent],
    cwd: here,
    env: { ...process.env, ...env },
  };
}

function options(over: Partial<AcpTurnOptions> & { prompt: string }): AcpTurnOptions {
  return {
    launch: launch(),
    cwd: here,
    idleTimeoutMs: 5_000,
    cancelGraceMs: 200,
    decide: async () => "allow",
    ...over,
  };
}

const files: AcpMedia[] = [
  { name: "memo.ogg", mimeType: "audio/ogg", dataBase64: "QUJD" },
  { name: "spec.pdf", mimeType: "application/pdf", dataBase64: "JVBER" },
];

describe("startAcpTurn media against a real ACP agent process", () => {
  it("sends audio and PDF as prompt blocks when the agent advertises audio", async () => {
    const result = await startAcpTurn(
      options({
        launch: launch({ FAKE_PROMPT_AUDIO: "1" }),
        prompt: "media",
        media: files,
      }),
    ).result;
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("media:audio:audio/ogg,resource:application/pdf");
    expect(result.mediaSkipped).toEqual([]);
  });

  it("sends no files and reports them skipped when the agent does not advertise media", async () => {
    const result = await startAcpTurn(options({ prompt: "media", media: files })).result;
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("media:none");
    expect(result.mediaSkipped).toEqual(["memo.ogg", "spec.pdf"]);
  });

  it("surfaces a -32602 refusal of the files as a media error, not a text error", async () => {
    const result = await startAcpTurn(
      options({
        launch: launch({ FAKE_PROMPT_AUDIO: "1", FAKE_REJECT_MEDIA: "1" }),
        prompt: "media",
        media: files,
      }),
    ).result;
    expect(result.stopReason).toBe("error:media rejected: -32602: unsupported media in prompt");
  });

  it("reports the agent's own name and version from initialize", async () => {
    const result = await startAcpTurn(
      options({
        launch: launch({ FAKE_AGENT_NAME: "codex-acp", FAKE_AGENT_VERSION: "0.176.0" }),
        prompt: "echo:hi",
      }),
    ).result;
    expect(result.agent).toEqual({ name: "codex-acp", version: "0.176.0" });
  });

  it("still asks the phone about each approval when Codex 0.176 is the agent", async () => {
    // Codex 0.176 and newer send approval requests to the user by default. The turn must hand each one to the
    // decision callback and finish once it is answered.
    const asked: string[] = [];
    const result = await startAcpTurn(
      options({
        launch: launch({ FAKE_AGENT_NAME: "codex-acp", FAKE_AGENT_VERSION: "0.176.0" }),
        prompt: "perm",
        decide: async (req) => {
          asked.push(req.toolCall.title);
          return "reject";
        },
      }),
    ).result;
    expect(asked).toEqual(["npm test"]);
    expect(result.stopReason).toBe("end_turn");
    expect(result.permissions).toEqual([
      { title: "npm test", kind: "execute", decision: "reject" },
    ]);
  });
});

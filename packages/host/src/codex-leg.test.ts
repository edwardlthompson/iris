import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ApprovalLevel } from "./approval-ladder.js";
import { runCliLegTurn } from "./cli-leg-run.js";
import {
  CODEX_BUNDLED_DEFAULT_MODEL,
  CODEX_BUNDLED_DEFAULT_SLUG,
  codexBundledModels,
  codexDefaultModel,
  codexSpec,
  codexSupportsOption,
  codexVersionAtLeast,
  detectCodexProvider,
} from "./codex-leg.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "..", "adapter-acp", "fixtures", "fake-acp-agent.mjs");

// Codex 0.176.0 and newer send each approval to the user by default instead of to its own reviewer. On the Codex leg
// that request arrives as session/request_permission, which the fake agent sends for the "perm" prompt.
function runCodex(level: ApprovalLevel, allow: boolean) {
  const asked: string[] = [];
  const turn = runCliLegTurn({
    spec: { ...codexSpec(process.execPath), args: [fakeAgent] },
    level,
    prompt: "perm",
    cwd: here,
    idleTimeoutMs: 5_000,
    askPhone: async (summary) => {
      asked.push(summary);
      return allow;
    },
  });
  return { turn, asked };
}

describe("Codex approval requests", () => {
  it("go to the phone on Auto and run when the phone allows", async () => {
    const { turn, asked } = runCodex("auto", true);
    const result = await turn.result;
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.text).toContain("outcome:allow-once");
  });

  it("are refused when the phone denies them on Ask", async () => {
    const { turn, asked } = runCodex("ask", false);
    const result = await turn.result;
    expect(asked).toEqual(["execute: npm test"]);
    expect(result.text).toContain("outcome:reject-once");
  });

  it("are allowed without asking on Turbo", async () => {
    const { turn, asked } = runCodex("turbo", false);
    const result = await turn.result;
    expect(asked).toEqual([]);
    expect(result.text).toContain("outcome:allow-once");
  });
});

describe("Codex 0.177.3+ bundled catalog and provider defaults", () => {
  it("parses Codex CLI versions accurately around 0.177.3", () => {
    expect(codexVersionAtLeast("codex-cli 0.177.2")).toBe(false);
    expect(codexVersionAtLeast("codex-cli 0.177.3")).toBe(true);
    expect(codexVersionAtLeast("rust-v0.177.3")).toBe(true);
    expect(codexVersionAtLeast("0.178.0")).toBe(true);
  });

  it("defaults bundled catalog to GPT-6.3 Astra on 0.177.3+ across OpenAI, Bedrock, and Vertex", () => {
    for (const provider of ["openai", "bedrock", "vertex"] as const) {
      expect(codexDefaultModel("0.177.3", provider)).toMatchObject({
        slug: CODEX_BUNDLED_DEFAULT_SLUG,
        label: CODEX_BUNDLED_DEFAULT_MODEL,
      });
      expect(codexDefaultModel("0.178.1", provider).slug).toBe("gpt-6.3-astra");
      expect(codexBundledModels("0.177.3", provider)[0]?.slug).toBe("gpt-6.3-astra");
    }
  });

  it("keeps GPT-6.2 Astra as bundled default before 0.177.3", () => {
    for (const provider of ["openai", "bedrock", "vertex"] as const) {
      expect(codexDefaultModel("0.177.2", provider).slug).toBe("gpt-6.2-astra");
      expect(codexBundledModels("0.177.2", provider).map((m) => m.slug)).not.toContain(
        "gpt-6.3-astra",
      );
    }
  });

  it("detects OpenAI, Bedrock, and Vertex credentials", () => {
    expect(detectCodexProvider({}, false)).toBeNull();
    expect(detectCodexProvider({}, true)).toBe("openai");
    expect(detectCodexProvider({ OPENAI_API_KEY: "sk-test" }, false)).toBe("openai");
    expect(detectCodexProvider({ AWS_BEARER_TOKEN_BEDROCK: "tok" }, false)).toBe("bedrock");
    expect(
      detectCodexProvider(
        { AWS_ACCESS_KEY_ID: "AKIA", AWS_SECRET_ACCESS_KEY: "sec", AWS_REGION: "us-east-1" },
        false,
      ),
    ).toBe("bedrock");
    expect(
      detectCodexProvider(
        { GOOGLE_CLOUD_PROJECT: "proj", GOOGLE_APPLICATION_CREDENTIALS: "/tmp/adc.json" },
        false,
      ),
    ).toBe("vertex");
    expect(detectCodexProvider({ GOOGLE_GENAI_USE_VERTEXAI: "true" }, false)).toBe("vertex");
  });

  it("hides unsupported Persistent effort on Bedrock/Vertex and Fast mode on Vertex", () => {
    expect(codexSupportsOption("effort", "persistent", "openai")).toBe(true);
    expect(codexSupportsOption("effort", "persistent", "bedrock")).toBe(false);
    expect(codexSupportsOption("effort", "persistent", "vertex")).toBe(false);
    expect(codexSupportsOption("mode", "fast", "bedrock")).toBe(true);
    expect(codexSupportsOption("mode", "fast", "vertex")).toBe(false);
  });
});

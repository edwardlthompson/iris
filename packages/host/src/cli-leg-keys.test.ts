import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { codexSpec } from "./codex-leg.js";
import { runCliLegTurn } from "./cli-leg-run.js";
import {
  copilotSpec,
  cursorSpec,
  grokSpec,
  kiroSpec,
  legKeyEnv,
  legSignedIn,
} from "./cli-leg-specs.js";

const here = dirname(fileURLToPath(import.meta.url));
const fakeAgent = join(here, "..", "..", "adapter-acp", "fixtures", "fake-acp-agent.mjs");

describe("a leg is given its own key and no other", () => {
  it("passes only the key the leg's CLI reads, trimmed", () => {
    expect(
      legKeyEnv(kiroSpec("kiro-cli"), {
        KIRO_API_KEY: " kiro-test ",
        OPENAI_API_KEY: "openai-test",
      }),
    ).toEqual({ KIRO_API_KEY: "kiro-test" });
  });

  it("passes nothing when the key is unset or blank", () => {
    expect(legKeyEnv(grokSpec("grok"), { XAI_API_KEY: "   " })).toEqual({});
    expect(legKeyEnv(grokSpec("grok"), {})).toEqual({});
  });

  it("passes Grok its xAI key and nothing else", () => {
    expect(
      legKeyEnv(grokSpec("grok"), { XAI_API_KEY: "xai-test", KIRO_API_KEY: "kiro-test" }),
    ).toEqual({
      XAI_API_KEY: "xai-test",
    });
  });

  it("passes Copilot only its own token, never the GitHub token the host uses for git", () => {
    expect(
      legKeyEnv(copilotSpec("copilot"), {
        COPILOT_GITHUB_TOKEN: "copilot-test",
        GH_TOKEN: "gh-test",
        GITHUB_TOKEN: "gh-test",
      }),
    ).toEqual({ COPILOT_GITHUB_TOKEN: "copilot-test" });
  });

  it("gives Cursor no key, since its sign-in is its own", () => {
    expect(legKeyEnv(cursorSpec("cursor"), { CURSOR_API_KEY: "cursor-test" })).toEqual({});
  });
});

describe("Codex takes the saved OpenAI key only when it has no ChatGPT sign-in", () => {
  it("passes the trimmed key to Codex when no sign-in file exists", () => {
    expect(legKeyEnv(codexSpec("codex"), { OPENAI_API_KEY: " sk-test " }, false)).toEqual({
      OPENAI_API_KEY: "sk-test",
    });
  });

  it("withholds the key from Codex while the ChatGPT sign-in exists, so the subscription is used", () => {
    expect(legKeyEnv(codexSpec("codex"), { OPENAI_API_KEY: "sk-test" }, true)).toEqual({});
  });

  it("reads the sign-in from Codex's own file in the user's home folder", () => {
    expect(codexSpec("codex").signedInFile).toBe(join(homedir(), ".codex", "auth.json"));
  });

  it("counts a leg as signed in only while its sign-in file exists", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-signin-"));
    try {
      const file = join(dir, "auth.json");
      expect(legSignedIn({ signedInFile: file })).toBe(false);
      writeFileSync(file, "{}");
      expect(legSignedIn({ signedInFile: file })).toBe(true);
      expect(legSignedIn({})).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the leg's own process receives its key (fake ACP agent, a real child process)", () => {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const name of ["KIRO_API_KEY", "OPENAI_API_KEY"]) saved[name] = process.env[name];
    process.env.KIRO_API_KEY = "kiro-test-key";
    process.env.OPENAI_API_KEY = "openai-test-key";
  });
  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  function askFakeAgent(prompt: string) {
    const spec = { ...kiroSpec(process.execPath), args: [fakeAgent] };
    const turn = runCliLegTurn({
      spec,
      level: "turbo",
      prompt,
      cwd: here,
      idleTimeoutMs: 5_000,
      askPhone: async () => false,
    });
    return turn.result;
  }

  it("gives Kiro's process KIRO_API_KEY", async () => {
    const result = await askFakeAgent("env:KIRO_API_KEY");
    expect(result.text).toContain("KIRO_API_KEY=kiro-test-key");
  });

  it("withholds the host's other keys from Kiro's process", async () => {
    const result = await askFakeAgent("env:OPENAI_API_KEY");
    expect(result.text).toContain("OPENAI_API_KEY=");
    expect(result.text).not.toContain("openai-test-key");
  });
});

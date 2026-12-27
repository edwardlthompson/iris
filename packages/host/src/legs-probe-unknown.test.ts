import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  commandCheckAnswer,
  forgetProbeReadings,
  probeOllamaModels,
  probeOllamaModelsKnown,
  snapshotLegs,
} from "./legs.js";

/** A fetch that runs out of time, the way AbortSignal.timeout ends a request. */
const timedOutFetch = (async () => {
  throw Object.assign(new Error("The operation was aborted due to timeout"), {
    name: "TimeoutError",
  });
}) as unknown as typeof fetch;

/** A fetch that Ollama refuses while it is not running. */
const refusedFetch = (async () => {
  throw new TypeError("fetch failed");
}) as unknown as typeof fetch;

/** A fetch that gets Ollama's reply: a body, and whether the status is ok. */
const replyFetch = (body: unknown, ok = true) =>
  (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe("probeOllamaModelsKnown: null when the answer did not come; an empty list when Ollama is not running", () => {
  it("answers null when the request runs out of time", async () => {
    expect(await probeOllamaModelsKnown(timedOutFetch)).toBeNull();
  });

  it("answers null when Ollama replies with an error", async () => {
    expect(await probeOllamaModelsKnown(replyFetch({}, false))).toBeNull();
  });

  it("answers an empty list when Ollama refuses the connection", async () => {
    expect(await probeOllamaModelsKnown(refusedFetch)).toEqual([]);
  });

  it("lists the models Ollama reports", async () => {
    const models = await probeOllamaModelsKnown(
      replyFetch({ models: [{ name: "hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS" }] }),
    );
    expect(models).toEqual(["hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS"]);
  });

  it("answers an empty list when Ollama reports no models", async () => {
    expect(await probeOllamaModelsKnown(replyFetch({ models: [] }))).toEqual([]);
  });
});

describe("probeOllamaModels keeps its answer: an empty list when the answer did not come", () => {
  it("gives an empty list on a timeout and on a refused connection", async () => {
    expect(await probeOllamaModels(timedOutFetch)).toEqual([]);
    expect(await probeOllamaModels(refusedFetch)).toEqual([]);
  });
});

describe("commandCheckAnswer: a check cut short by its timeout says nothing; a command that is not found is false", () => {
  it("is null when the check was killed by its timeout", () => {
    const killed = Object.assign(new Error("Command failed"), {
      killed: true,
      signal: "SIGTERM",
      code: null,
    });
    expect(commandCheckAnswer(killed)).toBeNull();
  });

  it("is false when the check ran and the command is not found", () => {
    const notFound = Object.assign(new Error("Command failed"), { code: 1, killed: false });
    expect(commandCheckAnswer(notFound)).toBe(false);
  });
});

describe("snapshotLegs keeps the last real Ollama and tool readings through a timed-out probe", () => {
  // Stubs for the probes this test is not about, so a snapshot starts no real CLI. The short cap keeps each probe brief.
  const quiet = {
    probeTimeoutMs: 300,
    readCli: (async () => ({ ready: false, authLost: false, tool: null })) as never,
    probeCodex: async () => ({
      installed: false,
      version: null,
      provider: null,
      defaultModel: "GPT-6.3 Astra",
    }),
    probeMuse: async () => ({
      installed: false,
      version: null,
      authenticated: false,
      defaultModel: "Muse Spark 1.3",
    }),
    readActions: async () => null,
    probeGithub: async () => ({ authenticated: false, authLost: false, ghInstalled: false }),
    probeOllama: async () => [],
    probeBin: async () => false,
  };
  const never = () => new Promise<never>(() => {});
  const legNamed = (snap: Awaited<ReturnType<typeof snapshotLegs>>, id: string) =>
    snap.legs.find((l) => l.id === id);

  beforeEach(() => forgetProbeReadings());
  afterEach(() => vi.unstubAllEnvs());

  it("keeps Ollama connected when a later Ollama probe times out", async () => {
    await snapshotLegs({
      ...quiet,
      probeOllama: async () => ["hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS"],
    });
    const snap = await snapshotLegs({ ...quiet, probeOllama: never });
    expect(legNamed(snap, "ollama")?.connected).toBe(true);
  }, 20_000);

  it("shows Ollama as not running when its only probe times out", async () => {
    const snap = await snapshotLegs({ ...quiet, probeOllama: never });
    expect(legNamed(snap, "ollama")?.connected).toBe(false);
  }, 20_000);

  it("takes a real empty answer as real, so a timeout after it does not bring back the older list", async () => {
    await snapshotLegs({
      ...quiet,
      probeOllama: async () => ["hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS"],
    });
    await snapshotLegs({ ...quiet, probeOllama: async () => [] });
    const snap = await snapshotLegs({ ...quiet, probeOllama: never });
    expect(legNamed(snap, "ollama")?.connected).toBe(false);
  }, 20_000);

  it("keeps OpenCode connected when a later tool check times out", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    await snapshotLegs({ ...quiet, probeBin: async (bin) => bin === "opencode" });
    const snap = await snapshotLegs({ ...quiet, probeBin: never });
    expect(legNamed(snap, "opencode")?.connected).toBe(true);
  }, 20_000);

  it("takes a real not-found as real: OpenCode is off once its tool is gone", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    await snapshotLegs({ ...quiet, probeBin: async () => true });
    const snap = await snapshotLegs({ ...quiet, probeBin: async () => false });
    expect(legNamed(snap, "opencode")?.connected).toBe(false);
  }, 20_000);
});

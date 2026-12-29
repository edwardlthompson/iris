import { describe, expect, it, vi } from "vitest";
import {
  cleanTranscriptOffline,
  createDefaultCleanupLlm,
  polishTranscript,
} from "./stt-cleanup.js";

describe("stt-cleanup (STT-09)", () => {
  it("strips filler words, capitalizes I, and removes duplicate words offline", () => {
    expect(cleanTranscriptOffline("um i run the the tests please uh")).toBe(
      "I run the tests please",
    );
  });

  it("resolves spoken self-corrections offline", () => {
    expect(cleanTranscriptOffline("set timeout to 10, actually no, 30")).toBe("Set timeout to 30");
    expect(cleanTranscriptOffline("use blue scratch that use red")).toBe("Use red");
  });

  it("keeps raw transcript untouched for Undo and prefers LLM result when available", async () => {
    const res = await polishTranscript("um set it to 5 actually no 15", {
      llmFn: async () => "Set it to 15.",
    });
    expect(res.method).toBe("llm");
    expect(res.text).toBe("Set it to 15.");
    expect(res.raw).toBe("um set it to 5 actually no 15");
    expect(res.changed).toBe(true);
  });

  it("createDefaultCleanupLlm calls Venice JUDGE_MODEL first when an API key is set", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "Check the build plan and fix STT." } }],
      }),
    });
    const llmFn = createDefaultCleanupLlm({ apiKey: "test-key", fetchImpl });
    const res = await polishTranscript("check the build plan and fix stt", { llmFn });
    expect(res.method).toBe("llm");
    expect(res.text).toBe("Check the build plan and fix STT.");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("api.venice.ai");
  });

  it("falls back to deterministic offline cleanup when LLM fails", async () => {
    const res = await polishTranscript("um fix the the build", {
      llmFn: async () => {
        throw new Error("boom");
      },
    });
    expect(res.method).toBe("offline");
    expect(res.text).toBe("Fix the build");
    expect(res.changed).toBe(true);
  });
});

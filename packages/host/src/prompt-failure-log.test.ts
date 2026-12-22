import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clearPromptFailureDedupForTest,
  isFailureStopReason,
  latestFailureFile,
  promptFailureLogFile,
  readRecentPromptFailures,
  recordPromptFailure,
} from "./prompt-failure-log.js";

describe("prompt-failure-log", () => {
  it("classifies failure stop reasons and ignores user cancels or clean turns", () => {
    expect(isFailureStopReason("cancelled", "Stopped.")).toBe(false);
    expect(isFailureStopReason("interrupted", "Stopped.")).toBe(false);
    expect(isFailureStopReason("end_turn", "All tests pass.")).toBe(false);
    expect(isFailureStopReason("guardian_stop", "Stopped: loop guard")).toBe(true);
    expect(isFailureStopReason("timeout", "")).toBe(true);
    expect(isFailureStopReason("error:no_available_leg", "")).toBe(true);
    expect(isFailureStopReason("end_turn", "Reached the 24-step limit after 24 tool steps.")).toBe(
      true,
    );
  });

  it("writes redacted JSONL + latest-failure.md and deduplicates repeated entries", () => {
    clearPromptFailureDedupForTest();
    const home = mkdtempSync(join(tmpdir(), "iris-fail-log-"));
    try {
      const ok1 = recordPromptFailure({
        home,
        source: "pool",
        leg: "ollama",
        model: "ollama:qwen3.5:27b",
        stopReason: "guardian_stop",
        cwd: "C:\\Users\\alice\\AetherFeed",
        prompt: "Run with key sk-1234567890abcdef123456 and mail me at alice@example.com",
        error: "Stopped: local context compaction failed to shrink the prompt twice in a row.",
        elapsedMs: 52_000,
        steps: ["read_file: BUILD_PLAN.md", "read_file: COMPLETED_TASKS.md"],
        notes: ["Shortened 1 old tool result"],
        streamId: "abc-123",
        usage: { inputTokens: 32974, outputTokens: 86, costUsd: 0 },
        localBudget: { mode: "gpu", numCtx: 16384, compactChars: 17310, reason: "gpu(24GB)" },
      });
      expect(ok1).toBe(true);
      // Same streamId inside dedup window is ignored.
      const dup = recordPromptFailure({
        home,
        source: "code",
        leg: "pool",
        streamId: "abc-123",
        error: "duplicate",
      });
      expect(dup).toBe(false);

      const rows = readRecentPromptFailures(10, home);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.category).toBe("compaction_loop");
      expect(rows[0]?.prompt).not.toContain("sk-1234567890abcdef123456");
      expect(rows[0]?.prompt).not.toContain("alice@example.com");
      expect(rows[0]?.cwd).not.toContain("Users\\alice");

      const md = readFileSync(latestFailureFile(home), "utf8");
      expect(md).toContain("compaction_loop");
      expect(md).toContain("ollama:qwen3.5:27b");
      expect(md).toContain("compactChars=`17310`");
      expect(md).toContain("read_file: BUILD_PLAN.md");
      expect(md).toContain("Shortened 1 old tool result");
      expect(promptFailureLogFile(home)).toContain("prompt-failures.jsonl");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

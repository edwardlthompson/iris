import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  runFocusedSearch,
  runMultiRepoQueue,
  runWithRetryPolicy,
  shouldSuppressBotNotice,
} from "./p2-schedule-ops.js";
import {
  createSharedSession,
  getSharedSession,
  listCustomModes,
  saveCustomMode,
} from "./p2-session-modes.js";

describe("P2 batch 2 features", () => {
  it("retries 429 errors with fallback model, checks quiet overrides, runs multi-repo queue, and rewrites focus searches", async () => {
    let calls = 0;
    const res = await runWithRetryPolicy(
      "primary-model",
      async (m) => {
        calls += 1;
        if (m === "primary-model") throw new Error("429 rate limit");
        return `ok:${m}`;
      },
      { maxRetries: 1, baseDelayMs: 5, fallbackModels: ["backup-model"] },
    );
    expect(res).toBe("ok:backup-model");
    expect(calls).toBe(3);

    expect(
      shouldSuppressBotNotice({
        inGlobalQuiet: true,
        quietOverride: "bypass_high",
        priority: "high",
      }),
    ).toBe(false);
    expect(
      shouldSuppressBotNotice({ inGlobalQuiet: true, quietOverride: "respect", priority: "high" }),
    ).toBe(true);

    const qRes = await runMultiRepoQueue(
      [
        { id: "r1", repoPath: "/a", prompt: "test" },
        { id: "r2", repoPath: "/b", prompt: "lint" },
      ],
      async (j) => j.id.toUpperCase(),
    );
    expect(qRes.map((r) => r.result)).toEqual(["R1", "R2"]);

    expect(runFocusedSearch("transformers", "academic").query).toContain("site:arxiv.org");
    expect(runFocusedSearch("NVDA", "finance").query).toContain("site:sec.gov");
  });

  it("manages shared multi-device sessions and custom Code modes", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-modes-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const snap = createSharedSession("chat1", "Test Chat", [{ k: "human", t: "hi" }]);
      expect(getSharedSession(snap.token)?.title).toBe("Test Chat");

      saveCustomMode({
        id: "sec",
        name: "Security Auditor",
        systemPrompt: "Audit code.",
        allowedTools: ["read_file", "grep_search"],
      });
      expect(listCustomModes().length).toBe(1);
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  applyOfflineCloudTurns,
  readSyncedCloudKeys,
  resetSyncedTurnIdsForTest,
} from "./cloud-sync.js";

describe("cloud-sync (BUILD_PLAN #26)", () => {
  it("reads provider keys from cloud-coding.env, auth.json, and env", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-sync-"));
    try {
      writeFileSync(
        join(dir, "cloud-coding.env"),
        "VENICE_API_KEY=vn-file\nANTHROPIC_API_KEY=ant-file\n",
      );
      writeFileSync(join(dir, "auth.json"), JSON.stringify({ deepseek: "ds-auth" }));
      const keys = readSyncedCloudKeys(dir, {
        OPENAI_API_KEY: "oa-env",
        GEMINI_API_KEY: "gm-env",
      });
      expect(keys).toEqual({
        venice: "vn-file",
        anthropic: "ant-file",
        deepseek: "ds-auth",
        openai: "oa-env",
        gemini: "gm-env",
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("applies offline turns once and records spend", () => {
    resetSyncedTurnIdsForTest();
    const rememberTurn = vi.fn();
    const recordSpend = vi.fn();
    const turns = [
      {
        id: "t1",
        prompt: "hello offline",
        reply: "world offline",
        provider: "venice",
        model: "llama-3.3-70b",
        tokens: 150,
        costUsd: 0.01,
        ts: 1700000000000,
      },
    ];
    const first = applyOfflineCloudTurns(turns, { rememberTurn, recordSpend });
    const second = applyOfflineCloudTurns(turns, { rememberTurn, recordSpend });
    expect(first).toEqual(["t1"]);
    expect(second).toEqual(["t1"]);
    expect(rememberTurn).toHaveBeenCalledTimes(1);
    expect(recordSpend).toHaveBeenCalledWith({
      usd: 0.01,
      tokens: 150,
      model: "venice/llama-3.3-70b",
    });
  });
});

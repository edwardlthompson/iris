import { describe, expect, it } from "vitest";
import { runWithRetryPolicy } from "./p2-schedule-ops.js";

describe("runWithRetryPolicy time limit", () => {
  it("aborts the attempt's signal when the time limit fires", async () => {
    let seen: AbortSignal | undefined;
    await expect(
      runWithRetryPolicy(
        "model-a",
        (_model, signal) => {
          seen = signal;
          return new Promise<never>(() => {});
        },
        { timeoutMs: 20, maxRetries: 0 },
      ),
    ).rejects.toThrow("Timeout after 20ms");
    expect(seen?.aborted).toBe(true);
  });

  it("stops the timed-out attempt before a retry starts", async () => {
    const signals: AbortSignal[] = [];
    await expect(
      runWithRetryPolicy(
        "model-a",
        (_model, signal) => {
          signals.push(signal);
          return new Promise<never>(() => {});
        },
        { timeoutMs: 20, maxRetries: 1, baseDelayMs: 10 },
      ),
    ).rejects.toThrow("Timeout after 20ms");
    expect(signals).toHaveLength(2);
    expect(signals[0]?.aborted).toBe(true);
  });

  it("leaves an attempt that finishes in time running", async () => {
    let seen: AbortSignal | undefined;
    const value = await runWithRetryPolicy(
      "model-a",
      async (_model, signal) => {
        seen = signal;
        return "done";
      },
      { timeoutMs: 1_000 },
    );
    expect(value).toBe("done");
    expect(seen?.aborted).toBe(false);
  });
});

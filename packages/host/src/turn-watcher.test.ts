import { describe, expect, it, vi } from "vitest";
import { isBrainTranscriptBusy } from "./sources-antigravity.js";
import { watchIdeTurnCompletion } from "./turn-watcher.js";

describe("antigravity busy detection and final-reply turn watcher", () => {
  it("stays busy across >15s commands and active background tasks, clearing only on final reply", () => {
    const toolStep = [
      JSON.stringify({ type: "USER_INPUT", content: "<USER_REQUEST>Build</USER_REQUEST>" }),
      JSON.stringify({
        type: "MODEL",
        content: "",
        tool_calls: [{ name: "run_command", args: { CommandLine: '"pnpm test"' } }],
      }),
    ];
    // Previously >15s flipped busy to false and fired false notifications; now stays busy up to 3m
    expect(isBrainTranscriptBusy(toolStep, 45_000)).toBe(true);

    const bgRunning = [
      ...toolStep,
      JSON.stringify({
        type: "GENERIC",
        content: "Tool is running as a background task with task id: conv/task-7\n",
      }),
      // Intermediate assistant status message with NO tool_calls while background task runs!
      JSON.stringify({ type: "MODEL", content: "Waiting for background task to finish." }),
    ];
    expect(isBrainTranscriptBusy(bgRunning, 50_000)).toBe(true);

    const bgFinishedAndFinalReply = [
      ...bgRunning,
      JSON.stringify({
        type: "SYSTEM_MESSAGE",
        content: 'Task id "conv/task-7" finished with result:\nCommand exited with code 0.',
      }),
      JSON.stringify({ type: "MODEL", content: "All checks passed." }),
    ];
    expect(isBrainTranscriptBusy(bgFinishedAndFinalReply, 2_000)).toBe(false);
  });

  it("fires completion callback only once after 3 consecutive idle polls", async () => {
    vi.useFakeTimers();
    try {
      const states = [true, false, true, false, false, false];
      let idx = 0;
      let reply = "old reply";
      const settled: Array<{ leg: string; model: string; text: string }> = [];

      watchIdeTurnCompletion({
        leg: "antigravity",
        title: "Iris · Antigravity",
        modelLabel: "Gemini 4 Carbon · medium",
        pollMs: 500,
        isBusy: async () => {
          const v = states[Math.min(idx++, states.length - 1)]!;
          if (!v && idx >= 4) reply = "Final agent answer ready.";
          return v;
        },
        readLatestAssistantReply: () => reply,
        onSettled: (p) => settled.push(p),
      });

      // Transient false at idx=1 followed by true at idx=2 must NOT fire early!
      await vi.advanceTimersByTimeAsync(2000);
      expect(settled).toHaveLength(0);

      // 3 consecutive idle checks -> fires once with final reply
      await vi.advanceTimersByTimeAsync(2000);
      expect(settled).toHaveLength(1);
      expect(settled[0]?.text).toBe("Final agent answer ready.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives each run its own completion, so a second run on the same leg does not cancel the first", async () => {
    vi.useFakeTimers();
    try {
      let busy = true;
      let reply = "old reply";
      const settled: string[] = [];
      const watch = (model: string) =>
        watchIdeTurnCompletion({
          leg: "antigravity",
          title: "Iris · Antigravity",
          modelLabel: model,
          pollMs: 500,
          isBusy: async () => busy,
          readLatestAssistantReply: () => reply,
          onSettled: (p) => settled.push(p.model),
        });

      watch("first run");
      await vi.advanceTimersByTimeAsync(1000);
      watch("second run");
      busy = false;
      reply = "Final agent answer ready.";

      await vi.advanceTimersByTimeAsync(12_000);
      expect(settled.sort()).toEqual(["first run", "second run"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

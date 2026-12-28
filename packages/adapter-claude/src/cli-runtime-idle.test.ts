import { describe, expect, it } from "vitest";
import { runToEnd, summarizeClaudeFailureTail } from "./cli-runtime.js";

const node = process.execPath;

describe("runToEnd idle limit", () => {
  it("stops a run that prints nothing for the idle limit, and says so", async () => {
    const started = Date.now();
    const result = await runToEnd(
      node,
      ["-e", "console.log('started'); setInterval(() => {}, 1000);"],
      undefined,
      undefined,
      undefined,
      300,
    );
    expect(result.stalled).toBe(true);
    expect(result.timedOut).toBe(false);
    expect(result.stdout).toContain("started");
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 20_000);

  it("keeps a run that keeps printing, even when it runs past the idle limit in total", async () => {
    // Ticks every 200 ms for 2.4 s in total, against a 1.5 s idle limit. The limit is wide enough that Node's
    // own startup under a loaded test run cannot count as idle time.
    const script =
      "let n = 0; const t = setInterval(() => { console.log('tick ' + n); n += 1; if (n === 12) { clearInterval(t); } }, 200);";
    const result = await runToEnd(node, ["-e", script], undefined, undefined, undefined, 1_500);
    expect(result.stalled).toBe(false);
    expect(result.timedOut).toBe(false);
    expect(result.code).toBe(0);
  }, 20_000);

  it("flags timedOut when the overall run limit fires even while stdout keeps ticking", async () => {
    const script = "setInterval(() => { console.log('tick'); }, 100);";
    const result = await runToEnd(
      node,
      ["-e", script],
      undefined,
      undefined,
      undefined,
      5_000,
      undefined,
      undefined,
      450,
    );
    expect(result.timedOut).toBe(true);
    expect(result.stalled).toBe(false);
  }, 20_000);
});

describe("summarizeClaudeFailureTail", () => {
  it("extracts readable last task and session id instead of truncated NDJSON", () => {
    const stdout = [
      JSON.stringify({
        type: "task_started",
        description: "Wait for PR checks to finish",
        session_id: "3f76d960-a9cc-4557-9500-6369cf1eae58",
      }),
      '{"type":"tool_progress","tool_u',
    ].join("\n");
    const summary = summarizeClaudeFailureTail(stdout, "");
    expect(summary).toContain("last task: Wait for PR checks to finish");
    expect(summary).toContain("session 3f76d960-a9cc-4557-9500-6369cf1eae58");
    expect(summary).not.toContain('{"type":"tool_progress"');
  });
});

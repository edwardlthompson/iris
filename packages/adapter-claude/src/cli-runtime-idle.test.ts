import { describe, expect, it } from "vitest";
import { runToEnd } from "./cli-runtime.js";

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
    expect(result.code).toBe(0);
  }, 20_000);
});

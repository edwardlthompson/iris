import assert from "node:assert/strict";
import { test } from "node:test";
import { decide, estimate, outputTokensOf, planRuns, PROMPTS } from "./measure-thinking.mjs";

test("plans two runs per prompt: the default effort, then one lower effort", () => {
  const runs = planRuns({ lower: "medium" });
  assert.equal(PROMPTS.length, 20);
  assert.equal(runs.length, 40);
  assert.equal(runs[0].effort, null);
  assert.equal(runs[1].effort, "medium");
  for (const run of runs) {
    assert.ok(run.args.includes("stream-json"), "reads the result event of each run");
    assert.ok(run.args.includes("plan"), "runs in plan mode, so a prompt cannot edit files");
  }
  assert.ok(runs.filter((r) => r.effort === null).every((r) => !r.args.includes("--effort")));
  assert.ok(
    runs
      .filter((r) => r.effort)
      .every((r) => r.args[r.args.indexOf("--effort") + 1] === "medium"),
  );
});

test("refuses an effort level the CLI does not accept", () => {
  assert.throws(() => planRuns({ lower: "extreme" }), /effort/);
});

test("reads the output tokens from the result event of a stream-json run", () => {
  const lines = [
    '{"type":"system","subtype":"init"}',
    '{"type":"assistant","message":{"usage":{"output_tokens":5}}}',
    '{"type":"result","subtype":"success","usage":{"input_tokens":12,"output_tokens":345}}',
  ];
  assert.equal(outputTokensOf(lines), 345);
});

test("gives no number for a run with no result event", () => {
  assert.equal(outputTokensOf(['{"type":"system"}', "not json"]), null);
});

test("estimates the weekly share from thinking over all output, scaled by the weekly usage", () => {
  // Default 1000 and lower 600 for each of two prompts: thinking 800 of 3200 output tokens, a quarter.
  // The weekly reading moved from 10 to 14, so the runs used 4 points and thinking is about 1 point.
  const r = estimate({
    outDefault: [1000, 1000],
    outLower: [600, 600],
    weeklyBefore: 10,
    weeklyAfter: 14,
  });
  assert.equal(r.thinkingTokens, 800);
  assert.equal(r.totalOutput, 3200);
  assert.equal(r.weeklyUsed, 4);
  assert.equal(r.weeklyShare, 1);
  assert.equal(r.decision, "keep");
});

test("applies the owner's bands: under 3 keeps thinking on, 3 to 5 asks, 5 or more lowers", () => {
  assert.equal(decide(0.5, 10), "keep");
  assert.equal(decide(2.9, 10), "keep");
  assert.equal(decide(3, 10), "ask");
  assert.equal(decide(4.9, 10), "ask");
  assert.equal(decide(5, 10), "lower");
});

test("is inconclusive when the weekly reading did not move", () => {
  const r = estimate({ outDefault: [1000], outLower: [600], weeklyBefore: 10, weeklyAfter: 10 });
  assert.equal(r.decision, "inconclusive");
});

test("refuses a weekly reading that went down, because the window rolled over", () => {
  assert.throws(
    () => estimate({ outDefault: [1], outLower: [1], weeklyBefore: 10, weeklyAfter: 9 }),
    /went down/,
  );
});

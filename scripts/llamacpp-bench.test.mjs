import assert from "node:assert/strict";
import { test } from "node:test";
import { compareBuilds, parseBenchJson, summarize } from "./llamacpp-bench.mjs";

const OLDER = JSON.stringify([
  { build_number: 13841, n_prompt: 0, n_gen: 128, avg_ts: 20, stddev_ts: 0.5 },
  { build_number: 13841, n_prompt: 512, n_gen: 0, avg_ts: 100, stddev_ts: 2 },
]);

test("parses decode and prompt rows from llama-bench JSON", () => {
  const rows = parseBenchJson(OLDER);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["decode", "prompt"],
  );
  assert.equal(rows[0].tokensPerSecond, 20);
  assert.equal(rows[1].buildNumber, 13841);
});

test("rejects output that is not an array", () => {
  assert.throws(() => parseBenchJson('{"error":"x"}'), /not a JSON array/);
});

test("summarizes each build, and compares the newer build to the older in percent", () => {
  const older = summarize("b13841", parseBenchJson(OLDER));
  assert.equal(older.decodeTps, 20);
  assert.equal(older.promptTps, 100);
  const newer = summarize(
    "b13842",
    parseBenchJson(
      JSON.stringify([
        { build_number: 13842, n_prompt: 0, n_gen: 128, avg_ts: 22, stddev_ts: 0.4 },
        { build_number: 13842, n_prompt: 512, n_gen: 0, avg_ts: 95, stddev_ts: 2 },
      ]),
    ),
  );
  assert.deepEqual(compareBuilds(older, newer), { decodeChangePct: 10, promptChangePct: -5 });
});

test("a missing row reads as null, never as zero", () => {
  const empty = summarize("b1", []);
  assert.equal(empty.decodeTps, null);
  assert.deepEqual(compareBuilds(empty, empty), { decodeChangePct: null, promptChangePct: null });
});

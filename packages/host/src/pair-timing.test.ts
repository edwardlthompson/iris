import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recordPairTiming } from "./pair-timing.js";

describe("recordPairTiming", () => {
  it("appends the reply and how long it took, and never a token", () => {
    const home = mkdtempSync(join(tmpdir(), "iris-pair-"));
    recordPairTiming({ reply: "paired", ms: 42, byToken: true }, home);
    recordPairTiming(
      { reply: "error", ms: 3, byToken: false, reason: "fingerprint_mismatch" },
      home,
    );
    const lines = readFileSync(join(home, "pair-timing.jsonl"), "utf8").trim().split("\n");
    expect(lines.map((l) => JSON.parse(l))).toMatchObject([
      { reply: "paired", ms: 42, byToken: true },
      { reply: "error", ms: 3, byToken: false, reason: "fingerprint_mismatch" },
    ]);
    expect(lines.join("\n")).not.toMatch(/"token"|"code"/);
  });
});

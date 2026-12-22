import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { compactMessages, elideOldToolResults, type CompactableMessage } from "../pool-compact.js";
import { runPostEditDiagnostics } from "../pool-diagnostics.js";
import { computeExportBlastRadiusCard, detectChangedExports } from "./blast-radius.js";
import { buildPreFlightXrayPack, PREFLIGHT_MAX_TOKENS } from "./preflight.js";
import { SystemOneClient } from "./systemone.js";
import {
  buildPinnedWorkingState,
  evaluateMidTurnStallGate,
  scoreToolResultRelevance,
  WORKING_STATE_MAX_CHARS,
} from "./working-memory.js";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    try {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe("Mid-turn precision guidance: X-ray, blast-radius, .test.ts diagnostics, working_state, stall gate (#105)", () => {
  it("builds Step-1 Pre-Flight X-ray pack resolving #row IDs, file:line slices, and exported symbols within <= 1,500 tokens", () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-xray-"));
    tempDirs.push(repo);
    writeFileSync(
      join(repo, "BUILD_PLAN.md"),
      "- 🔲 [AGENT][LOCAL] **#105** Precision guidance\n",
      "utf8",
    );
    const lines = Array.from(
      { length: 30 },
      (_, i) => `export function computeWidget${i}() { return ${i}; }`,
    ).join("\n");
    writeFileSync(join(repo, "widget.ts"), lines, "utf8");

    const xray = buildPreFlightXrayPack(
      "Complete #105 and inspect widget.ts:15 and symbol computeWidget2",
      repo,
    );
    expect(xray).toContain("<preflight_xray>");
    expect(xray).toContain("[BUILD_PLAN #105]");
    expect(xray).toContain("[File widget.ts:15]");
    expect(xray.length).toBeLessThanOrEqual(PREFLIGHT_MAX_TOKENS * 4 + 64);
  });

  it("computes LSP Caller Impact Card on export signature edits within 1,500ms cap", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-blast-"));
    tempDirs.push(repo);
    const before = "export function greet(name: string): string { return name; }\n";
    const after = "export function greet(name: string, loud: boolean): string { return name; }\n";
    expect(detectChangedExports(before, after)).toEqual([{ name: "greet", line: 1, column: 17 }]);

    writeFileSync(join(repo, "greet.ts"), after, "utf8");
    writeFileSync(
      join(repo, "caller.ts"),
      'import { greet } from "./greet.js";\ngreet("hi", true);\n',
      "utf8",
    );

    const card = await computeExportBlastRadiusCard({
      relPath: "greet.ts",
      beforeContent: before,
      afterContent: after,
      repoRoot: repo,
    });
    expect(card).toContain("Caller Impact Card");
    expect(card).toContain("caller.ts");
  });

  it("runs immediate inline diagnostics on .test.ts syntax errors", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-testdiag-"));
    tempDirs.push(repo);
    const badTest = join(repo, "sample.test.ts");
    writeFileSync(badTest, "export const broken = (((;\n", "utf8");
    const out = await runPostEditDiagnostics("sample.test.ts", badTest, repo);
    expect(out).toContain("TypeScript test diagnostics");
  });

  it("preserves pinned <= 400-token <working_state> across compaction and elides low-relevance tool dumps first", () => {
    const pinned = buildPinnedWorkingState({
      checklist: [{ id: "R1", text: "Fix speech pace", status: "met" }],
      modifiedPaths: new Set(["apps/phone/www/speech-pace.js"]),
      deadEnds: ["[Step 1 dead-end reverted]: wrong import"],
    });
    expect(pinned.length).toBeLessThanOrEqual(WORKING_STATE_MAX_CHARS);

    const active = new Set(["apps/phone/www/speech-pace.js"]);
    const lowRel = "unrelated.md\n" + "x".repeat(4000);
    const highRel = "apps/phone/www/speech-pace.js\nerror TS2322\n" + "y".repeat(4000);
    expect(scoreToolResultRelevance(highRel, active)).toBeGreaterThan(
      scoreToolResultRelevance(lowRel, active),
    );

    const msgs: CompactableMessage[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "prompt" },
      { role: "tool", tool_call_id: "1", content: highRel },
      { role: "tool", tool_call_id: "2", content: lowRel },
      { role: "tool", tool_call_id: "3", content: "recent 1" },
      { role: "tool", tool_call_id: "4", content: "recent 2" },
    ];
    // Target cuts just ONE tool output -> lowRel (index 3) is elided BEFORE highRel (index 2)!
    const cut = elideOldToolResults(msgs, {
      triggerChars: 5000,
      targetChars: 6000,
      keepRecent: 2,
      activePaths: active,
    });
    expect(cut).toBe(1);
    expect(String(msgs[3]?.content)).toContain("characters left out");
    expect(String(msgs[2]?.content)).not.toContain("characters left out");

    // Compacting preserves pinned <working_state>
    const longMsgs: CompactableMessage[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "prompt" },
      ...Array.from({ length: 20 }, (_, i) => ({
        role: "user" as const,
        content: `msg ${i} ${"z".repeat(400)}`,
      })),
    ];
    expect(compactMessages(longMsgs, 2000, 4, pinned)).toBe(true);
    expect(String(longMsgs[2]?.content)).toContain("<working_state>");
    expect(String(longMsgs[2]?.content)).toContain("apps/phone/www/speech-pace.js");
  });

  it("triggers 6-step making_progress stall noul gate when probability < 0.40", async () => {
    const client = new SystemOneClient({
      apiKey: "jev-key",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ answers: { making_progress: { probability: 0.22 } } }), {
          status: 200,
        })) as typeof fetch,
    });
    const gate = await evaluateMidTurnStallGate({
      step: 6,
      recentSteps: ["read_file: a.ts", "read_file: b.ts"],
      modifiedCount: 0,
      consecutiveReadSteps: 6,
      systemOne: client,
    });
    expect(gate.stalled).toBe(true);
    expect(gate.guidance).toContain("Supervisor Stall Check at step 6");

    // A 7-requirement task exploring distinct files at step 6 must NOT stall prematurely.
    const multi = await evaluateMidTurnStallGate({
      step: 6,
      recentSteps: [
        "read_file: a.kt",
        "read_file: b.kt",
        "grep_search: sync",
        "grep_search: star",
        "list_files: examples",
        "read_file: Player.kt",
      ],
      modifiedCount: 0,
      consecutiveReadSteps: 6,
      requirementCount: 7,
      systemOne: client,
    });
    expect(multi.stalled).toBe(false);
  });
});

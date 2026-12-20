import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ADVERSARY_MAX_ROUNDS,
  filterActionableObjections,
  runCrossModelAdversaryGate,
} from "./adversary.js";
import type { GroundTruthAuditPacket } from "./audit-packet.js";
import {
  formatGuardrailsPromptBlock,
  MAX_GUARDRAIL_LINES,
  readAdversaryGuardrails,
  recordAdversaryLesson,
} from "./mistake-memory.js";
import { SystemOneClient } from "./systemone.js";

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

function makePacket(overrides: Partial<GroundTruthAuditPacket> = {}): GroundTruthAuditPacket {
  return {
    checklist: [
      { id: "R1", text: "Add rate calculation", status: "met" },
      { id: "R2", text: "Wire Android TTS rate", status: "met" },
    ],
    manifest: [{ path: "apps/phone/www/speech-pace.js", added: 30, deleted: 0 }],
    stubHits: [],
    diffHunks: "+++ b/apps/phone/www/speech-pace.js\n+export function catchUpRate() { return 1; }",
    commandRuns: [{ command: "pnpm test", ok: true, tail: "4 passed" }],
    fencedWorkerClaim: '<worker_claim untrusted="true">\nAll done!\n</worker_claim>',
    touchesFrontend: false,
    ...overrides,
  };
}

describe("Cross-Model Adversary gate + citation filter + mistake memory (#102)", () => {
  it("strips subjective style nitpicks and uncited complaints while keeping cited R# / stub objections", () => {
    const pkt = makePacket();
    const filtered = filterActionableObjections(
      [
        {
          reqId: "R1",
          citedPath: "apps/phone/www/speech-pace.js",
          probability: 0.4,
          reason: "nit: consider renaming variable x to chars",
        },
        {
          reqId: "R2",
          citedPath: "nonexistent/file.ts",
          probability: 0.3,
          reason: "R2 missing in nonexistent/file.ts",
        },
        {
          reqId: "R2",
          citedPath: "apps/phone/www/speech-pace.js",
          probability: 0.35,
          reason: "R2 Android TTS rate was never wired.",
        },
      ],
      pkt,
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.reqId).toBe("R2");
  });

  it("evaluates per-requirement noul (<0.80 -> unmet), zeroes box when target_present < 0.70, and enforces 2-round dispute cap", async () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-adv-"));
    tempDirs.push(repo);

    const client = new SystemOneClient({
      apiKey: "jev-key",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            answers: {
              r1_met: { probability: 0.94 },
              r2_met: { probability: 0.42 },
              ui_rendered_cleanly: { probability: 0.91 },
              target_present: { probability: 0.35 },
              target_bounds: { box: [120, 200, 480, 320] },
            },
          }),
          { status: 200, headers: { "X-Tokens-Remaining": "98500" } },
        )) as typeof fetch,
    });

    const receipt = await runCrossModelAdversaryGate({
      repoRoot: repo,
      packet: makePacket({
        touchesFrontend: true,
        screenshotDataUrl: "data:image/png;base64,AAAA",
      }),
      authorModel: "grok-4.7",
      round: 0,
      jevApiKey: "jev-key",
      systemOne: client,
    });

    expect(receipt.approved).toBe(false);
    expect(receipt.reviewerModel).toBe("jev-1.16.0");
    expect(receipt.jevTokensRemaining).toBe(98500);
    // R2 (< 0.80) and UI (target_present 0.35 < 0.70) both caught; targetBounds zeroed because target_present < 0.70!
    expect(receipt.objections.map((o) => o.reqId)).toEqual(["R2", "UI"]);
    expect(receipt.visualCheck?.targetBounds).toEqual([0, 0, 0, 0]);
    expect(readAdversaryGuardrails(repo).length).toBeGreaterThanOrEqual(1);
    expect(formatGuardrailsPromptBlock(repo)).toContain("<repo_guardrails>");

    // Round 2 hits ADVERSARY_MAX_ROUNDS -> auto-passes with disputeCapReached=true
    const capped = await runCrossModelAdversaryGate({
      repoRoot: repo,
      packet: makePacket(),
      authorModel: "grok-4.7",
      round: ADVERSARY_MAX_ROUNDS,
      jevApiKey: "jev-key",
      systemOne: client,
    });
    expect(capped.approved).toBe(true);
    expect(capped.disputeCapReached).toBe(true);
  });

  it("caps .iris/guardrails.md at <= 15 deduped lines", () => {
    const repo = mkdtempSync(join(tmpdir(), "iris-mem-"));
    tempDirs.push(repo);
    for (let i = 0; i < 22; i += 1) {
      recordAdversaryLesson(repo, `[R1] Always sync Capacitor assets on change #${i}`);
    }
    expect(readAdversaryGuardrails(repo)).toHaveLength(MAX_GUARDRAIL_LINES);
  });
});

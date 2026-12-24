/**
 * Rule R-19 (docs/IRIS_RULES.md): when the Cross-Model Adversary gate falls back to its deterministic evaluator, it
 * speaks only for facts it can check: the turn's own checklist and its stub hits. It never approves a turn while a
 * checklist item is unsettled, and it reports no visual check and no per-item score taken from its keyword heuristic.
 */
import { describe, expect, it } from "vitest";
import { ADVERSARY_MAX_ROUNDS, runCrossModelAdversaryGate } from "./adversary.js";
import type { GroundTruthAuditPacket } from "./audit-packet.js";
import type { RequirementItem } from "./requirements.js";

// The setup the local traps use (T14): no JEV key and no injected pool evaluator, so the gate runs its deterministic
// fallback. Each test below also checks the receipt's reviewerModel, so a test cannot pass on the wrong path.
const FALLBACK = {
  authorModel: "ollama:qwen3.5:27b",
  poolModels: ["venice/deepseek-v4-1-flash"],
  jevApiKey: "",
  round: 0,
};

function packet(overrides: Partial<GroundTruthAuditPacket> = {}): GroundTruthAuditPacket {
  return {
    checklist: [
      { id: "R1", text: "Add rate calculation", status: "met" },
      { id: "R2", text: "Wire Android TTS rate", status: "pending" },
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

describe("the deterministic fallback of the adversary gate (R-19)", () => {
  it("does not approve while a checklist item is pending, and names that item", async () => {
    const res = await runCrossModelAdversaryGate({ ...FALLBACK, packet: packet() });
    expect(res.reviewerModel).toBe("deterministic-heuristic");
    expect(res.approved).toBe(false);
    expect(res.objections.map((o) => o.reqId)).toEqual(["R2"]);
    expect(res.objections[0]?.reason).toMatch(/pending/);
  });

  it("checks every checklist item, not only the first eight", async () => {
    const checklist: RequirementItem[] = Array.from({ length: 9 }, (_, i) => ({
      id: `R${i + 1}`,
      text: `Requirement ${i + 1}`,
      status: "met" as const,
    }));
    checklist[8] = { id: "R9", text: "Ninth requirement", status: "pending" };
    const res = await runCrossModelAdversaryGate({ ...FALLBACK, packet: packet({ checklist }) });
    expect(res.reviewerModel).toBe("deterministic-heuristic");
    expect(res.approved).toBe(false);
    expect(res.objections.map((o) => o.reqId)).toEqual(["R9"]);
  });

  it("approves when every item is met, or deferred with a blocker note of at least eight characters", async () => {
    const res = await runCrossModelAdversaryGate({
      ...FALLBACK,
      packet: packet({
        checklist: [
          { id: "R1", text: "Add rate calculation", status: "met" },
          {
            id: "R2",
            text: "Wire Android TTS rate",
            status: "deferred",
            note: "waiting on the TTS vendor key",
          },
        ],
      }),
    });
    expect(res.reviewerModel).toBe("deterministic-heuristic");
    expect(res.approved).toBe(true);
    expect(res.objections).toEqual([]);
  });

  it("keeps a deferred item with a short or missing note, and an unmet item, blocking", async () => {
    const res = await runCrossModelAdversaryGate({
      ...FALLBACK,
      packet: packet({
        checklist: [
          { id: "R1", text: "Add rate calculation", status: "deferred", note: "later" },
          { id: "R2", text: "Wire Android TTS rate", status: "deferred" },
          { id: "R3", text: "Add a test", status: "unmet" },
        ],
      }),
    });
    expect(res.approved).toBe(false);
    expect(res.objections.map((o) => o.reqId)).toEqual(["R1", "R2", "R3"]);
  });

  it("reports the fallback's item scores as settled facts, not heuristic numbers", async () => {
    const res = await runCrossModelAdversaryGate({ ...FALLBACK, packet: packet() });
    expect(res.itemScores).toEqual({ R1: 1, R2: 0 });
  });

  it("raises no visual objection and reports no visual check from the heuristic", async () => {
    const res = await runCrossModelAdversaryGate({
      ...FALLBACK,
      packet: packet({
        checklist: [{ id: "R1", text: "Add rate calculation", status: "met" }],
        commandRuns: [],
        touchesFrontend: true,
        screenshotDataUrl: "data:image/png;base64,AAAA",
      }),
    });
    expect(res.reviewerModel).toBe("deterministic-heuristic");
    expect(res.objections.filter((o) => o.reqId === "UI")).toEqual([]);
    expect(res.visualCheck).toBeUndefined();
  });

  it("still blocks on a stub the fallback can see", async () => {
    const res = await runCrossModelAdversaryGate({
      ...FALLBACK,
      packet: packet({
        checklist: [{ id: "R1", text: "Add rate calculation", status: "met" }],
        stubHits: [{ path: "apps/phone/www/speech-pace.js", snippet: "// TODO: wire the rate" }],
      }),
    });
    expect(res.approved).toBe(false);
    expect(res.objections.map((o) => o.citedPath)).toEqual(["apps/phone/www/speech-pace.js"]);
  });

  // Open gap (R-19): the dispute cap approves after two rounds whatever is still pending. Kept as a failing
  // expectation so the gap stays visible until the owner decides whether a turn may finish that way.
  it.fails(
    "still lets a turn with a pending item through once the dispute cap is reached (open gap R-19: owner decision)",
    async () => {
      const res = await runCrossModelAdversaryGate({
        ...FALLBACK,
        round: ADVERSARY_MAX_ROUNDS,
        packet: packet(),
      });
      expect(res.approved).toBe(false);
    },
  );

  // Open gap (R-19): the receipt still names the pool as the reviewer kind for a fallback run. Changing it would
  // change what the phone shows, so the owner decides.
  it.fails(
    "labels a fallback receipt's reviewer kind as skipped, not pool (open gap R-19: owner decision)",
    async () => {
      const res = await runCrossModelAdversaryGate({ ...FALLBACK, packet: packet() });
      expect(res.reviewerKind).toBe("skipped");
    },
  );
});

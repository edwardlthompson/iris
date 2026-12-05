import { describe, expect, it } from "vitest";
import type { AaCategoryLadders } from "./benchmark-ladder.js";
import { ladderInventory, type Quota } from "./model-ladder.js";
import { statusReply, type StatusSnapshot } from "./status-reply.js";
import { TIERS } from "./tier-shift.js";

const QUOTA: Quota = {
  cursorLeft: 80,
  groups: {},
  claudeOn: true,
  antiOn: false,
  poolOn: true,
  poolModels: ["venice/claude-sonnet-5-5", "venice/deepseek-v4-1-flash"],
  creditsOut: {},
};

function snapshot(): StatusSnapshot {
  return {
    bestLeg: "claude",
    legs: [],
    models: ladderInventory(QUOTA),
    poolModels: QUOTA.poolModels ?? [],
    usage: null,
    pickedModel: "claude:sonnet-5.5",
  } as unknown as StatusSnapshot;
}

const BASE = {
  fingerprint: "fp",
  remoteAccess: null,
  releaseWatch: null,
};

describe("statusReply", () => {
  it("carries the routing plan, legs and pool models in one reply", () => {
    const reply = statusReply({ ...BASE, snap: snapshot(), ladderAa: undefined, remoteGist: "g1" });
    expect(reply).toMatchObject({
      type: "status",
      paired: true,
      fingerprint: "fp",
      poolModels: QUOTA.poolModels,
    });
    expect(reply.ladderPlan.tiers).toHaveLength(TIERS.length);
    const listed = reply.ladderPlan.tiers.flatMap((t) => t.models.map((m) => m.id));
    expect(listed).toContain("pool:venice/claude-sonnet-5-5");
    const claudeId = ladderInventory(QUOTA).find((m) => m.leg === "claude")!.id;
    expect(listed).toContain(claudeId);
  });

  it("marks the AA scores as not loaded when no live ladders are given", () => {
    const reply = statusReply({ ...BASE, snap: snapshot(), ladderAa: undefined, remoteGist: null });
    expect(reply.ladderPlan.aaAvailable).toBe(false);
  });

  it("marks the AA scores as loaded when live ladders are given", () => {
    const ladderAa: Partial<AaCategoryLadders> = {};
    const reply = statusReply({ ...BASE, snap: snapshot(), ladderAa, remoteGist: null });
    expect(reply.ladderPlan.aaAvailable).toBe(true);
  });

  it("sends the remote gist id, or null when there is none", () => {
    const base = { ...BASE, snap: snapshot(), ladderAa: undefined };
    expect(statusReply({ ...base, remoteGist: "g1" }).remote).toEqual({ gist: "g1" });
    expect(statusReply({ ...base, remoteGist: null }).remote).toEqual({ gist: null });
  });
});

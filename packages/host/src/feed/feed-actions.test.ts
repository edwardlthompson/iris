import { describe, expect, it, vi } from "vitest";
import { BOT_APPROVAL_TIMEOUT_MS } from "../approvals.js";
import { dispatchFeedQuickAction, handleFeedComment, type FeedActionDeps } from "./feed-actions.js";
import type { FeedEvent } from "./feed-log.js";

function ev(overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    v: 1,
    seq: 1,
    ts: 1_700_000_000_000,
    kind: "approval.requested",
    actor: "system",
    actorKind: "system",
    repo: null,
    refs: ["appr_1"],
    interrupt: "notify",
    summary: "Approve shell command",
    payload: {},
    hash: "h_appr_1",
    ...overrides,
  };
}

function makeDeps(overrides: Partial<FeedActionDeps> = {}): FeedActionDeps {
  return {
    now: 1_700_000_000_000 + 60_000,
    settleApproval: vi.fn(() => true),
    runRoutineNow: vi.fn(),
    retryModel: vi.fn(),
    openThread: vi.fn(),
    routeTurn: vi.fn(),
    ...overrides,
  };
}

describe("feed-actions comments & quick actions (S87-14)", () => {
  it("resolves an approval comment and enforces the 30-minute expiry", async () => {
    const deps = makeDeps();
    const ok = await handleFeedComment(ev(), "approve", deps);
    expect(ok).toEqual({ ok: true, mode: "approval", decision: "Allow", feedItemId: "h_appr_1" });
    expect(deps.settleApproval).toHaveBeenCalledWith("appr_1", "Allow");

    const expired = await handleFeedComment(
      ev(),
      "approve",
      makeDeps({ now: 1_700_000_000_000 + BOT_APPROVAL_TIMEOUT_MS + 1 }),
    );
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.error).toMatch(/30-minute/);
  });

  it("routes a routine comment as a turn carrying feedItemId without creating a routine", async () => {
    const deps = makeDeps();
    const routineItem = ev({
      kind: "routine.ran",
      actor: "bot_ci",
      refs: ["rt_1"],
      hash: "h_rt_1",
    });
    const res = await handleFeedComment(routineItem, "check why it failed", deps);
    expect(res).toEqual({
      ok: true,
      mode: "turn",
      feedItemId: "h_rt_1",
      target: "bot",
      actor: "bot_ci",
    });
    expect(deps.routeTurn).toHaveBeenCalledWith({
      feedItemId: "h_rt_1",
      actor: "bot_ci",
      text: "check why it failed",
      target: "bot",
    });
    expect(deps.runRoutineNow).not.toHaveBeenCalled();
  });

  it("dispatches all five quick actions to existing routes", async () => {
    const deps = makeDeps();
    expect((await dispatchFeedQuickAction("approve", ev(), deps)).ok).toBe(true);
    expect((await dispatchFeedQuickAction("deny", ev(), deps)).ok).toBe(true);
    expect((await dispatchFeedQuickAction("run-now", ev({ refs: ["rt_1"] }), deps)).ok).toBe(true);
    expect((await dispatchFeedQuickAction("retry-model", ev(), deps)).ok).toBe(true);
    expect((await dispatchFeedQuickAction("open-thread", ev(), deps)).ok).toBe(true);
    expect(deps.settleApproval).toHaveBeenCalledTimes(2);
    expect(deps.runRoutineNow).toHaveBeenCalledWith("rt_1");
    expect(deps.retryModel).toHaveBeenCalledTimes(1);
    expect(deps.openThread).toHaveBeenCalledTimes(1);
  });
});

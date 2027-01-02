import { describe, expect, it, vi } from "vitest";
import { dispatchOpenUIAction, OPENUI_ACTION_VERBS } from "../www/openui-actions.js";

describe("openui-actions verb dispatch & refusals (S87-20)", () => {
  it("routes all verbs to existing host WebSocket and UI routes", () => {
    expect(OPENUI_ACTION_VERBS).toHaveLength(7);
    const send = vi.fn();

    expect(dispatchOpenUIAction("approve", { targetId: "ap_1" }, { send }).route).toBe(
      "approval_reply",
    );
    expect(dispatchOpenUIAction("deny", { targetId: "ap_1" }, { send }).route).toBe(
      "approval_reply",
    );
    expect(dispatchOpenUIAction("run_routine", { targetId: "rt_1" }, { send }).route).toBe(
      "routine_run_now",
    );
    expect(
      dispatchOpenUIAction("save_ledger", { row: { id: "l1", status: "proposed" } }, { send })
        .route,
    ).toBe("ledger_save");
    expect(
      dispatchOpenUIAction("raise_cap", { targetId: "b1", monthlyCapUsd: 10 }, { send }).route,
    ).toBe("bot_save_bundle");
    expect(dispatchOpenUIAction("open_thread", { targetId: "b1" }, { send }).route).toBe(
      "bot_thread",
    );
    expect(
      dispatchOpenUIAction("open_bot_settings", { targetId: "b1", field: "approval" }, { send })
        .route,
    ).toBe("open_bot_settings");
    expect(send).toHaveBeenCalledTimes(7);
  });

  it("refuses forbidden or invalid verbs with clear reasons", () => {
    const send = vi.fn();
    const badVerb = dispatchOpenUIAction("nuke_host", {}, { send });
    expect(badVerb.ok).toBe(false);
    expect(badVerb.reason).toMatch(/unknown OpenUI verb/i);

    const activate = dispatchOpenUIAction("save_ledger", { row: { status: "active" } }, { send });
    expect(activate.ok).toBe(false);
    expect(activate.reason).toMatch(/PM cannot activate/i);

    const badCap = dispatchOpenUIAction(
      "raise_cap",
      { targetId: "b1", monthlyCapUsd: -5 },
      { send },
    );
    expect(badCap.ok).toBe(false);
    expect(badCap.reason).toMatch(/positive USD/i);
    expect(send).not.toHaveBeenCalled();
  });
});

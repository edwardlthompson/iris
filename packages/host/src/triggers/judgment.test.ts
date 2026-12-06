import { describe, expect, it, vi } from "vitest";
import { gateAndRun } from "./judgment.js";

const done = async () => ({ ok: true, text: "done" });

describe("gateAndRun (judgment check)", () => {
  it("runs the main turn once when the judge says yes", async () => {
    const judge = vi.fn(async () => true);
    const main = vi.fn(done);
    const res = await gateAndRun("only when a PR is ready", "context", judge, main);
    expect(res).toEqual({ status: "ran", result: { ok: true, text: "done" } });
    expect(judge).toHaveBeenCalledWith("only when a PR is ready", "context");
    expect(main).toHaveBeenCalledTimes(1);
  });

  it("makes no main call when the judge says no", async () => {
    const main = vi.fn(done);
    const res = await gateAndRun("a rule", "context", async () => false, main);
    expect(res).toEqual({ status: "judged_no" });
    expect(main).not.toHaveBeenCalled();
  });

  it("makes no main call when the judge fails, because a broken check counts as no", async () => {
    const main = vi.fn(done);
    const failing = async () => {
      throw new Error("model down");
    };
    const res = await gateAndRun("a rule", "context", failing, main);
    expect(res).toEqual({ status: "judge_failed", message: "model down" });
    expect(main).not.toHaveBeenCalled();
  });

  it("runs the main turn without asking the judge when there is no rule", async () => {
    const judge = vi.fn(async () => false);
    const main = vi.fn(done);
    const res = await gateAndRun(undefined, "context", judge, main);
    expect(res.status).toBe("ran");
    expect(judge).not.toHaveBeenCalled();
    expect(main).toHaveBeenCalledTimes(1);
  });

  it("reports a main turn that throws as a run that did not succeed", async () => {
    const boom = async () => {
      throw new Error("boom");
    };
    const res = await gateAndRun(undefined, "context", async () => true, boom);
    expect(res).toEqual({ status: "ran", result: { ok: false, text: "boom" } });
  });
});

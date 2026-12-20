import { describe, expect, it } from "vitest";
import { arenaResultView, arenaRunMessage } from "../www/arena-model.js";

describe("Multi-Model Arena on the phone (A-045)", () => {
  it("sends the trimmed prompt, and nothing for an empty one", () => {
    expect(arenaRunMessage("  compare these  ")).toEqual({
      type: "arena_run",
      prompt: "compare these",
    });
    expect(arenaRunMessage("   ")).toBeNull();
    expect(arenaRunMessage(undefined)).toBeNull();
  });

  it("caps the prompt at 4000 characters", () => {
    const msg = arenaRunMessage("x".repeat(5000));
    expect(msg?.prompt).toHaveLength(4000);
  });

  it("shows the two answers, with their models", () => {
    expect(
      arenaResultView({
        type: "arena_result",
        ok: true,
        prompt: "hi",
        a: { model: "m1", text: "one" },
        b: { model: "m2", text: "two" },
      }),
    ).toEqual({
      prompt: "hi",
      a: { model: "m1", text: "one" },
      b: { model: "m2", text: "two" },
    });
  });

  it("says why the arena did not run", () => {
    expect(
      arenaResultView({ type: "arena_result", ok: false, error: "Type a prompt first." }),
    ).toEqual({
      error: "Type a prompt first.",
    });
  });

  it("returns nothing for another message", () => {
    expect(arenaResultView({ type: "arena_vote_result", ok: true })).toBeNull();
    expect(arenaResultView(null)).toBeNull();
  });
});

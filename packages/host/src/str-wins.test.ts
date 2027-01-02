import { describe, expect, it, vi } from "vitest";
import { handleCodeExtraMessage, type BugbotTurnOpts } from "./control-code-extras.js";

function sendSpy() {
  const messages: Array<Record<string, unknown>> = [];
  return { messages, send: (payload: Record<string, unknown>) => void messages.push(payload) };
}

describe("bugbot review skips a diff it already reviewed (STR-01)", () => {
  it("reviews a diff once, skips it again, and reviews it again when forced or when the diff changes", async () => {
    const runTurn = vi.fn<
      (prompt: string, opts: BugbotTurnOpts) => Promise<{ text: string; model: string }>
    >(async () => ({ text: "[]", model: "m1" }));
    const root = resolveRoot("repo-str01");

    const first = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_review", diff: "diff A" }, first.send, {
      root,
      runTurn,
    });
    expect(first.messages[0]).toMatchObject({
      type: "bugbot_review_result",
      ok: true,
      model: "m1",
    });

    const again = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_review", diff: "diff A" }, again.send, {
      root,
      runTurn,
    });
    expect(again.messages[0]).toMatchObject({
      type: "bugbot_review_result",
      ok: true,
      skipped: true,
      findings: [],
    });
    expect(runTurn).toHaveBeenCalledTimes(1);

    const forced = sendSpy();
    await handleCodeExtraMessage(
      { type: "bugbot_review", diff: "diff A", force: true },
      forced.send,
      {
        root,
        runTurn,
      },
    );
    expect(runTurn).toHaveBeenCalledTimes(2);

    const changed = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_review", diff: "diff B" }, changed.send, {
      root,
      runTurn,
    });
    expect(runTurn).toHaveBeenCalledTimes(3);
    expect(changed.messages[0]).not.toHaveProperty("skipped");
  });

  it("a failed review is not remembered, so the same diff is tried again", async () => {
    const root = resolveRoot("repo-str01-fail");
    const failing = vi.fn<(prompt: string, opts: BugbotTurnOpts) => Promise<never>>(async () => {
      throw new Error("model busy");
    });
    const s1 = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_review", diff: "diff C" }, s1.send, {
      root,
      runTurn: failing,
    });
    expect(s1.messages[0]).toMatchObject({ ok: false, text: "model busy" });

    const ok = vi.fn<(prompt: string, opts: BugbotTurnOpts) => Promise<{ text: string }>>(
      async () => ({ text: "[]" }),
    );
    const s2 = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_review", diff: "diff C" }, s2.send, {
      root,
      runTurn: ok,
    });
    expect(ok).toHaveBeenCalledTimes(1);
    expect(s2.messages[0]).not.toHaveProperty("skipped");
  });
});

function resolveRoot(name: string): string {
  return `C:/${name}`;
}

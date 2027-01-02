import { describe, expect, it, vi } from "vitest";
import { buildFixPrompt, findingFromRequest, findingKey } from "./bugbot-review.js";
import { handleCodeExtraMessage, type BugbotTurnOpts } from "./control-code-extras.js";

const finding = {
  file: "src/a.ts",
  line: 12,
  severity: "high",
  category: "bug",
  summary: "Null check missing",
  suggestedFix: "Guard the value",
};

function sendSpy() {
  const messages: Record<string, unknown>[] = [];
  const send = (payload: Record<string, unknown>) => {
    messages.push(payload);
  };
  return { send, messages };
}

describe("findingFromRequest", () => {
  it("accepts a finding with a file, a line and a summary", () => {
    expect(findingFromRequest(finding)).toMatchObject({
      file: "src/a.ts",
      line: 12,
      severity: "high",
    });
  });

  it("refuses a finding with no summary, a bad line, or no object at all", () => {
    expect(findingFromRequest({ file: "a.ts", line: 3 })).toBeNull();
    expect(findingFromRequest({ ...finding, line: 0 })).toBeNull();
    expect(findingFromRequest({ ...finding, line: 1.5 })).toBeNull();
    expect(findingFromRequest({ ...finding, line: "x" })).toBeNull();
    expect(findingFromRequest("src/a.ts:12")).toBeNull();
  });

  it("turns an unknown severity into medium, as a review's output is", () => {
    expect(findingFromRequest({ ...finding, severity: "urgent" })?.severity).toBe("medium");
  });
});

describe("buildFixPrompt", () => {
  it("names the file, the line, the summary and the suggested fix", () => {
    const prompt = buildFixPrompt(findingFromRequest(finding)!);
    expect(prompt).toContain("src/a.ts:12");
    expect(prompt).toContain("Null check missing");
    expect(prompt).toContain("Suggested fix: Guard the value");
  });

  it("keeps commits and pushes for the owner, and leaves out a missing suggestion", () => {
    const prompt = buildFixPrompt({ ...findingFromRequest(finding)!, suggestedFix: "" });
    expect(prompt).toContain("Do not commit, push or merge");
    expect(prompt).not.toContain("Suggested fix");
  });
});

describe("findingKey", () => {
  it("is stable for one finding and changes with its line", () => {
    const a = findingFromRequest(finding)!;
    expect(findingKey(a)).toBe(findingKey({ ...a }));
    expect(findingKey(a)).not.toBe(findingKey({ ...a, line: 13 }));
  });
});

describe("bugbot_fix control case", () => {
  it("refuses a finding it cannot use, and runs no turn", async () => {
    const runTurn = vi.fn(async () => ({ text: "" }));
    const { send, messages } = sendSpy();
    const handled = await handleCodeExtraMessage(
      { type: "bugbot_fix", finding: { line: 3 } },
      send,
      { root: "C:/repo", runTurn },
    );
    expect(handled).toBe(true);
    expect(messages[0]).toMatchObject({ type: "bugbot_fix_result", ok: false });
    expect(runTurn).not.toHaveBeenCalled();
  });

  it("runs the fix as an approved turn, then re-reviews the diff read-only", async () => {
    const runTurn = vi.fn<(prompt: string, opts: BugbotTurnOpts) => Promise<{ text: string }>>(
      async (prompt) =>
        prompt.startsWith("Fix one finding")
          ? { text: "changed the guard" }
          : {
              text: '{"findings":[{"file":"src/a.ts","line":12,"severity":"low","category":"bug","summary":"Still odd"}]}',
            },
    );
    const { send, messages } = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_fix", finding }, send, {
      root: "C:/repo",
      runTurn,
      readDiff: async () => "diff --git a/src/a.ts b/src/a.ts",
    });
    expect(runTurn).toHaveBeenCalledTimes(2);
    expect(runTurn.mock.calls[0]?.[1]).toMatchObject({ approval: "ask" });
    expect(runTurn.mock.calls[1]?.[1]).toMatchObject({ readOnly: true, approval: "auto" });
    expect(messages[0]).toMatchObject({
      type: "bugbot_fix_result",
      ok: true,
      fixed: findingKey(findingFromRequest(finding)!),
      fixText: "changed the guard",
    });
    expect(messages[0]?.findings).toHaveLength(1);
  });

  it("skips the re-review when no diff is left", async () => {
    const runTurn = vi.fn(async () => ({ text: "done" }));
    const { send, messages } = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_fix", finding }, send, {
      root: "C:/repo",
      runTurn,
      readDiff: async () => "",
    });
    expect(runTurn).toHaveBeenCalledTimes(1);
    expect(messages[0]).toMatchObject({ ok: true });
    expect(String(messages[0]?.text)).toContain("No diff is left");
  });

  it("reports a failed turn as not ok, with its message", async () => {
    const runTurn = vi.fn(async () => {
      throw new Error("pool down");
    });
    const { send, messages } = sendSpy();
    await handleCodeExtraMessage({ type: "bugbot_fix", finding }, send, {
      root: "C:/repo",
      runTurn,
      readDiff: async () => "diff",
    });
    expect(messages[0]).toMatchObject({ type: "bugbot_fix_result", ok: false, text: "pool down" });
  });
});

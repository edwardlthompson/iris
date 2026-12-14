import { describe, expect, it } from "vitest";
import { turnCostEntries } from "./cost-ledger.js";

describe("turnCostEntries", () => {
  it("writes the chat row and the repo row for a turn in a repo", () => {
    const rows = turnCostEntries({
      ts: 1,
      chatId: "chat-1234567890",
      repoName: "Iris",
      repoPath: "C:/Users/edwar/Iris",
      model: "Claude Haiku 5.5",
      inputTokens: 120,
      outputTokens: 30,
    });
    expect(rows).toEqual([
      {
        ts: 1,
        kind: "chat",
        targetId: "chat-1234567890",
        targetLabel: "Iris · chat-123",
        model: "Claude Haiku 5.5",
        inputTokens: 120,
        outputTokens: 30,
        costUsd: 0,
        turns: 1,
      },
      {
        ts: 1,
        kind: "repo",
        targetId: "C:/Users/edwar/Iris",
        targetLabel: "Iris",
        model: "Claude Haiku 5.5",
        inputTokens: 120,
        outputTokens: 30,
        costUsd: 0,
        turns: 1,
      },
    ]);
  });

  it("writes only the chat row when no repo is locked", () => {
    const rows = turnCostEntries({ ts: 2, chatId: "c1", model: "m" });
    expect(rows.map((r) => r.kind)).toEqual(["chat"]);
    expect(rows[0]).toMatchObject({
      targetId: "c1",
      targetLabel: "c1",
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  it("counts a turn with no chat id under unified, as the chat's own rows are", () => {
    const rows = turnCostEntries({ ts: 3, chatId: undefined, model: "m" });
    expect(rows[0]).toMatchObject({ kind: "chat", targetId: "unified", targetLabel: "unified" });
  });
});

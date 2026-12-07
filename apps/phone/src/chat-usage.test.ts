import { describe, expect, it } from "vitest";
import {
  formatChatUsage,
  getChatUsage,
  isHighChatUsage,
  recordChatTurn,
} from "../www/chat-usage.js";

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
  };
}

describe("chat-usage", () => {
  it("tracks per-chat turns, tokens, and spend and flags high usage", () => {
    const storage = memStorage();
    const now = 1_700_000_000_000;
    recordChatTurn("chat-1", { totalTokens: 1200, costUsd: 0.4 }, { now, storage });
    const u = recordChatTurn(
      "chat-1",
      { totalTokens: 800, costUsd: 0.7 },
      { now: now + 1000, storage },
    );

    expect(u.turns).toBe(2);
    expect(u.turns24h).toBe(2);
    expect(u.tokens).toBe(2000);
    expect(u.costUsd).toBeCloseTo(1.1);
    expect(isHighChatUsage(u)).toBe(true);
    expect(formatChatUsage(u)).toBe("2 turns · $1.10");

    const other = getChatUsage("chat-2", { now, storage });
    expect(other.turns).toBe(0);
    expect(formatChatUsage(other)).toBe("0 turns");
  });
});

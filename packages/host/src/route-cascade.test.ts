import { describe, expect, it, vi } from "vitest";
import { runCascade } from "./route-cascade.js";

describe("cascade route verb (S93-08 / llm-cost-gateway MIT)", () => {
  it("falls through from a failing first source to the second and records both attempts", async () => {
    const candidates = [
      { id: "claude:sonnet-5.5", leg: "claude", label: "Claude Sonnet 5.5" },
      { id: "pool:gemini-pro", leg: "pool", label: "Gemini Pro", vendor: "google" },
      { id: "ollama:local", leg: "ollama", label: "Local" },
    ];
    const invoke = vi.fn(async (c: (typeof candidates)[number]) => {
      if (c.id === "pool:gemini-pro") return { ok: false as const, error: "rate limited" };
      if (c.id === "claude:sonnet-5.5") return { ok: true as const, value: "claude-reply" };
      return { ok: true as const, value: "ollama-reply" };
    });

    const out = await runCascade(candidates, invoke, {
      sourceOrder: ["vendor:google", "leg:claude", "leg:ollama"],
    });
    expect(out.verb).toBe("cascade");
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.value).toBe("claude-reply");
      expect(out.winnerId).toBe("claude:sonnet-5.5");
      expect(out.winnerSource).toBe("leg:claude");
    }
    expect(out.attempts.map((a) => ({ id: a.id, source: a.source, ok: a.ok }))).toEqual([
      { id: "pool:gemini-pro", source: "vendor:google", ok: false },
      { id: "claude:sonnet-5.5", source: "leg:claude", ok: true },
    ]);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("captures thrown errors and reports exhaustion when every candidate fails", async () => {
    const out = await runCascade(
      [{ id: "claude:haiku", leg: "claude", label: "Haiku" }],
      async () => {
        throw new Error("socket reset");
      },
    );
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error).toContain("socket reset");
      expect(out.attempts).toHaveLength(1);
    }
  });
});

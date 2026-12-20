import { afterEach, describe, expect, it } from "vitest";
import { jevUsageProduct } from "../usage-products.js";
import {
  getLatestJevTelemetry,
  loadJevCapabilities,
  resetJevTelemetryForTest,
  SystemOneClient,
} from "./systemone.js";

afterEach(() => {
  resetJevTelemetryForTest();
});

describe("SystemOneClient (#97)", () => {
  it("evaluates choice, score, noul, and paired box questions over JEV HTTPS and records X-Tokens-Remaining", async () => {
    const seenHeaders: Array<Record<string, string>> = [];
    const client = new SystemOneClient({
      apiKey: "jev-test-key",
      fetchImpl: (async (_url, init) => {
        const h = Object.fromEntries(new Headers(init?.headers).entries());
        seenHeaders.push(h);
        return new Response(
          JSON.stringify({
            answers: {
              cat: { value: "coding", confidence: 0.91 },
              comp: { value: 78, confidence: 0.85 },
              deep: { probability: 0.84 },
              btn_present: { probability: 0.3 },
              btn_box: { bounds: [10, 20, 100, 50] },
            },
          }),
          {
            status: 200,
            headers: {
              "X-Tokens-Remaining": "84500",
              "X-Tokens-Limit": "100000",
              "x-jev-model-pinned": "jev-1.14.0",
            },
          },
        );
      }) as typeof fetch,
    });

    const res = await client.evaluate({
      state: "Implement multi-file distributed lock with regression tests.",
      questions: [
        { id: "cat", type: "choice", prompt: "Category?", choices: ["coding", "writing", "math"] },
        { id: "comp", type: "score", prompt: "Complexity?" },
        { id: "deep", type: "noul", prompt: "Needs deep_reasoning?" },
        { id: "btn_present", type: "noul", prompt: "Is button present?" },
        { id: "btn_box", type: "box", prompt: "Button bounds?", pairedNoulId: "btn_present" },
      ],
    });

    expect(res.source).toBe("jev");
    expect(res.model).toBe("jev-1.14.0");
    expect(seenHeaders[0]?.["idempotency-key"]).toBeTruthy();
    expect(res.answers.cat).toMatchObject({ type: "choice", value: "coding", confidence: 0.91 });
    expect(res.answers.comp).toMatchObject({ type: "score", value: 78 });
    expect(res.answers.deep).toMatchObject({ type: "noul", probability: 0.84, value: true });
    // Paired noul < 0.70 zeroes out hallucinated box bounds!
    expect(res.answers.btn_box).toEqual({
      id: "btn_box",
      type: "box",
      present: false,
      bounds: null,
    });

    const tel = getLatestJevTelemetry();
    expect(tel?.tokensRemaining).toBe(84_500);
    const dial = jevUsageProduct(tel);
    expect(dial).toMatchObject({ id: "jev", d7Left: 85 });
    expect(dial.models).toContain("84.5k tokens left");
  });

  it("automatically falls back to free jev-1.14.0 when a paid model returns HTTP 402", async () => {
    const modelsTried: string[] = [];
    const client = new SystemOneClient({
      apiKey: "jev-unpaid-key",
      fetchImpl: (async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { model: string };
        modelsTried.push(body.model);
        if (body.model === "jev-1.16.0") {
          return new Response("Payment required", { status: 402 });
        }
        return new Response(JSON.stringify({ answers: { ok: { probability: 0.9 } } }), {
          status: 200,
          headers: { "X-Tokens-Remaining": "99000" },
        });
      }) as typeof fetch,
    });

    const res = await client.evaluate({
      model: "jev-latest",
      state: "Check status",
      questions: [{ id: "ok", type: "noul", prompt: "Is status ok?" }],
    });
    expect(modelsTried).toEqual(["jev-1.16.0", loadJevCapabilities().freeDefaultModel]);
    expect(res.source).toBe("jev");
    expect(res.model).toBe("jev-1.14.0");
  });

  it("uses pool evaluator when JEV key is unset, and deterministic offline evaluator when offline", async () => {
    const poolClient = new SystemOneClient({
      apiKey: null,
      poolEvaluator: async () => ({
        model: "venice/qwen-3-6-plus",
        rawJson: JSON.stringify({ answers: { q1: { probability: 0.88 } } }),
        costUsd: 0.0004,
      }),
    });
    const r1 = await poolClient.evaluate({
      state: "Edit src/billing.ts to fix rounding",
      questions: [{ id: "q1", type: "noul", prompt: "Is edit run?" }],
    });
    expect(r1.source).toBe("pool");
    expect(r1.model).toBe("venice/qwen-3-6-plus");

    const offlineClient = new SystemOneClient({ apiKey: null });
    const r2 = await offlineClient.evaluate({
      state: "Fix src/billing.ts rounding bug and add unit tests",
      questions: [
        { id: "edit", type: "noul", prompt: "is_edit_run" },
        { id: "gate", type: "noul", prompt: "needs_human" },
      ],
    });
    expect(r2.source).toBe("deterministic");
    expect(r2.answers.edit).toMatchObject({ type: "noul", value: true });
    // Mentioning billing.ts does NOT trigger needs_human!
    expect(r2.answers.gate).toMatchObject({ type: "noul", value: false });
  });

  it("enforces maxQuestions (8) and maxChoices (20) from jev-capabilities.json", async () => {
    const client = new SystemOneClient({ apiKey: null });
    await expect(
      client.evaluate({
        state: "x",
        questions: Array.from({ length: 9 }, (_, i) => ({
          id: `q${i}`,
          type: "noul" as const,
          prompt: "ok?",
        })),
      }),
    ).rejects.toThrow(/1\.\.8 questions/);
  });
});

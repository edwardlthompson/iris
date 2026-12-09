import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PROVIDER_HOLD_MS,
  clearProviderHolds,
  isProviderExhausted,
  isProviderHeld,
  noteProviderExhausted,
  providerOf,
} from "./bot-provider-holds.js";
import { modelCandidates } from "./bot-run-candidates.js";
import type { IrisBot } from "./bots-schedules.js";

const T0 = 1_000_000;

beforeEach(() => clearProviderHolds());
afterEach(() => clearProviderHolds());

describe("providerOf", () => {
  it("takes the provider from a pool model id", () => {
    expect(providerOf("pool:venice/openai-gpt-54-mini")).toBe("venice");
    expect(providerOf("ollama/qwen3:8b")).toBe("ollama");
  });

  it("uses the whole id when there is no provider prefix", () => {
    expect(providerOf("pool:claude-sonnet")).toBe("claude-sonnet");
  });
});

describe("isProviderExhausted", () => {
  it("reads a provider's own spent balance as exhaustion", () => {
    expect(
      isProviderExhausted(
        "Venice balance is exhausted ($0.08 USD / 0.00 DIEM). Top up at venice.ai.",
      ),
    ).toBe(true);
    expect(isProviderExhausted("Venice HTTP 402: no balance")).toBe(true);
  });

  it("reads Venice's real 402 wording as exhaustion", () => {
    expect(
      isProviderExhausted(
        'Venice HTTP 402: {"error":"Insufficient USD or Diem balance to complete request. Visit https://venice.ai/settings/api to add credits."}',
      ),
    ).toBe(true);
  });

  it("does not read a bad request or a pool-wide budget as one provider's exhaustion", () => {
    expect(isProviderExhausted("The model does not take this request.")).toBe(false);
    expect(isProviderExhausted("upstream failed")).toBe(false);
    expect(isProviderExhausted("LiteLLM 402 budget exhausted")).toBe(false);
  });
});

describe("a spent provider is held for a while", () => {
  it("is held until the hold time passes, then tried again", () => {
    noteProviderExhausted("venice", T0);
    expect(isProviderHeld("venice", T0 + 1)).toBe(true);
    expect(isProviderHeld("venice", T0 + PROVIDER_HOLD_MS)).toBe(false);
  });

  it("holds one provider only", () => {
    noteProviderExhausted("venice", T0);
    expect(isProviderHeld("ollama", T0 + 1)).toBe(false);
  });
});

function bot(over: Partial<IrisBot> = {}): IrisBot {
  return { id: "bot_test", name: "Test", mode: "chat", systemPrompt: "", ...over } as IrisBot;
}

const picked = { modelId: "pool:venice/openai-gpt-54-mini", archetype: "chat" as const };

describe("modelCandidates with a spent provider", () => {
  it("never tries a model on the spent provider", () => {
    noteProviderExhausted("venice", T0);
    const list = modelCandidates(
      bot(),
      picked,
      ["venice/openai-gpt-54-mini", "pool:ollama/qwen3:8b"],
      "balanced",
      false,
      [],
      T0 + 1,
    );
    expect(list.some((m) => providerOf(m) === "venice")).toBe(false);
  });

  it("ends with the local model, so a reply can still be made", () => {
    noteProviderExhausted("venice", T0);
    const list = modelCandidates(
      bot(),
      picked,
      ["venice/openai-gpt-54-mini", "ollama/qwen3:8b"],
      "balanced",
      false,
      [],
      T0 + 1,
    );
    expect(list.at(-1)).toBe("pool:ollama/qwen3:8b");
  });

  it("gives a pinned bot the fallbacks once its provider is spent", () => {
    noteProviderExhausted("venice", T0);
    const list = modelCandidates(
      bot({ model: picked.modelId }),
      picked,
      ["ollama/qwen3:8b"],
      "balanced",
      false,
      [],
      T0 + 1,
    );
    expect(list).toEqual(["pool:ollama/qwen3:8b"]);
  });

  it("keeps a pinned model as the only candidate while its provider is fine", () => {
    const list = modelCandidates(
      bot({ model: picked.modelId }),
      picked,
      [],
      "balanced",
      false,
      [],
      T0,
    );
    expect(list).toEqual([picked.modelId]);
  });
});

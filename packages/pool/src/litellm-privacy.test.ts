import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PoolSchema, type Pool } from "@iris/protocol";
import { generateLiteLLMConfig, LITELLM_MIN_VERSION } from "./litellm.js";
import { poolPrivacyLabel } from "./privacy.js";

const openrouter: Pool = {
  id: "openrouter",
  baseUrl: "https://openrouter.ai/api/v1",
  auth: { mode: "pool", keyRef: "OPENROUTER_API_KEY" },
  limits: {},
};

const venice: Pool = {
  id: "venice",
  baseUrl: "https://api.venice.ai/api/v1",
  auth: { mode: "pool", keyRef: "VENICE_API_KEY" },
  limits: {},
};

describe("LiteLLM floor and logging", () => {
  it("pins the LiteLLM floor to 1.112.2", () => {
    expect(LITELLM_MIN_VERSION).toBe("1.112.2");
  });

  it("turns off prompt and header logging in the generated config", () => {
    const yaml = generateLiteLLMConfig([venice]);
    expect(yaml).toContain("turn_off_message_logging: true");
    expect(yaml).toContain("store_prompts_in_spend_logs: false");
  });
});

describe("OpenRouter data-collection defaults", () => {
  it("sends data_collection deny and zdr true by default", () => {
    const yaml = generateLiteLLMConfig([openrouter]);
    expect(yaml).toContain("extra_body:");
    expect(yaml).toContain("data_collection: deny");
    expect(yaml).toContain("zdr: true");
  });

  it("adds no provider block to non-OpenRouter pools", () => {
    const yaml = generateLiteLLMConfig([venice]);
    expect(yaml).not.toContain("data_collection");
    expect(yaml).not.toContain("zdr:");
  });

  it("honours a per-pool opt-out", () => {
    const optOut: Pool = {
      ...openrouter,
      privacy: { dataCollection: "allow", zdr: false },
    };
    const yaml = generateLiteLLMConfig([optOut]);
    expect(yaml).toContain("data_collection: allow");
    expect(yaml).toContain("zdr: false");
    expect(yaml).not.toContain("data_collection: deny");
  });

  it("labels the default as ZDR and the opt-out as may-retain", () => {
    expect(poolPrivacyLabel(openrouter)).toMatch(/ZDR/);
    expect(
      poolPrivacyLabel({ ...openrouter, privacy: { dataCollection: "allow", zdr: false } }),
    ).toMatch(/may retain/i);
    expect(poolPrivacyLabel(venice)).toBe("");
  });

  it("the protocol schema accepts privacy and rejects an unknown value", () => {
    expect(() =>
      PoolSchema.parse({ ...openrouter, privacy: { dataCollection: "deny", zdr: true } }),
    ).not.toThrow();
    expect(() =>
      PoolSchema.parse({ ...openrouter, privacy: { dataCollection: "maybe", zdr: true } }),
    ).toThrow();
  });
});

describe("setup writes one OpenRouter setting to LiteLLM and pool.json", () => {
  const setup = readFileSync(
    new URL("../../../packaging/windows/setup-litellm-pool.ps1", import.meta.url),
    "utf8",
  );

  it("takes the LiteLLM retention values from one variable", () => {
    expect(setup).toContain("data_collection: $($OpenRouterPrivacy.dataCollection)");
    expect(setup).not.toContain("data_collection: deny");
  });

  it("writes the same setting into pool.json in both writes", () => {
    expect(setup.split("$pool.privacy = @{ openrouter = $OpenRouterPrivacy }").length - 1).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import { openRouterPrivacyFrom } from "./pool-privacy.js";

describe("openRouterPrivacyFrom", () => {
  it("defaults to deny and ZDR when pool.json has no privacy", () => {
    expect(openRouterPrivacyFrom(undefined)).toEqual({ dataCollection: "deny", zdr: true });
    expect(openRouterPrivacyFrom({})).toEqual({ dataCollection: "deny", zdr: true });
  });

  it("reads a per-pool opt-out", () => {
    expect(openRouterPrivacyFrom({ openrouter: { dataCollection: "allow", zdr: false } })).toEqual({
      dataCollection: "allow",
      zdr: false,
    });
  });

  it("reports an unreadable value as the weaker setting", () => {
    expect(openRouterPrivacyFrom({ openrouter: { dataCollection: "maybe", zdr: true } })).toEqual({
      dataCollection: "allow",
      zdr: false,
    });
    expect(openRouterPrivacyFrom({ openrouter: null })).toEqual({
      dataCollection: "allow",
      zdr: false,
    });
  });
});

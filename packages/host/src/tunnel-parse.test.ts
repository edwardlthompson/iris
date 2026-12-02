import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isRateLimited, parseQuickTunnelUrl } from "./tunnel-parse.js";

/** Real cloudflared output, recorded on the PC (2026-12-01). The hostname is replaced by a placeholder. */
const up = readFileSync(
  new URL("./fixtures/cloudflared/quick-tunnel-up.log", import.meta.url),
  "utf8",
);
/** The same tool when Cloudflare refuses a new quick tunnel: the provisioning request is rate limited. */
const refused = readFileSync(
  new URL("./fixtures/cloudflared/quick-tunnel-429.log", import.meta.url),
  "utf8",
);

describe("parseQuickTunnelUrl (Sprint 26, row 20)", () => {
  it("reads the tunnel address from the recorded output and gives it as a WebSocket URL", () => {
    const found = up
      .split("\n")
      .map(parseQuickTunnelUrl)
      .filter((u) => u !== null);
    expect(found).toEqual(["wss://quiet-river-example.trycloudflare.com"]);
  });

  it("ignores the other links cloudflared prints", () => {
    expect(
      parseQuickTunnelUrl("Thank you... https://www.cloudflare.com/website-terms/"),
    ).toBeNull();
    expect(parseQuickTunnelUrl("|  DNS  region1.v2.argotunnel.com  PASS")).toBeNull();
    expect(parseQuickTunnelUrl("https://developers.cloudflare.com/cloudflare-one/")).toBeNull();
  });

  it("finds no address in a refused provisioning attempt", () => {
    expect(
      refused
        .split("\n")
        .map(parseQuickTunnelUrl)
        .filter((u) => u !== null),
    ).toEqual([]);
  });

  it("accepts a bare address line too", () => {
    expect(parseQuickTunnelUrl("https://calm-hill-42.trycloudflare.com")).toBe(
      "wss://calm-hill-42.trycloudflare.com",
    );
  });
});

describe("isRateLimited", () => {
  it("recognises the 429 from the provisioning request", () => {
    expect(refused.split("\n").some(isRateLimited)).toBe(true);
  });

  it("does not flag the normal output", () => {
    expect(up.split("\n").some(isRateLimited)).toBe(false);
  });
});

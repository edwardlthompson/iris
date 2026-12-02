import { describe, expect, it } from "vitest";
import { LADDER_ORDER, rankOf, selectActiveRung } from "./ladder.js";

describe("transport ladder (Sprint 26, row 19)", () => {
  it("tries LAN first, then the Cloudflare quick tunnel, then the custom tunnel, then loopback", () => {
    expect(LADDER_ORDER).toEqual(["lan", "cf-tunnel", "custom-tunnel", "loopback"]);
  });

  it("has no Tailscale rung", () => {
    expect(LADDER_ORDER).not.toContain("tailscale");
  });

  it("picks the best available rung in ladder order", () => {
    expect(
      selectActiveRung({ "cf-tunnel": "wss://a.example", lan: "ws://10.0.0.7:7842" })?.rung,
    ).toBe("lan");
    expect(selectActiveRung({ "cf-tunnel": "wss://a.example" })?.rung).toBe("cf-tunnel");
    expect(selectActiveRung({ loopback: "ws://127.0.0.1:7842" })?.rung).toBe("loopback");
    expect(selectActiveRung({})).toBeNull();
  });

  it("ranks the rungs in ladder order, from 1", () => {
    expect(rankOf("lan")).toBe(1);
    expect(rankOf("cf-tunnel")).toBe(2);
    expect(rankOf("loopback")).toBe(4);
  });
});

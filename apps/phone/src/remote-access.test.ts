import { describe, expect, it } from "vitest";
import { remoteAccess } from "../www/onboarding-state.js";

describe("remoteAccess (Sprint 26, row 19)", () => {
  it("is on through the tunnel, which works from anywhere", () => {
    const r = remoteAccess("wss://thumb.trycloudflare.com");
    expect(r).toMatchObject({ state: "tunnel", on: true });
    expect(r.text).toMatch(/from anywhere/);
  });

  it("points to Settings for Remote access on a LAN address", () => {
    const r = remoteAccess("ws://10.0.0.7:7842");
    expect(r).toMatchObject({ state: "lan", on: false });
    expect(r.text).toMatch(/home Wi-Fi/);
    expect(r.text).toMatch(/Remote access in Settings/);
    expect(r.text).not.toMatch(/Tailscale/);
  });

  it("does not count a former Tailscale address as a route of its own", () => {
    expect(remoteAccess("ws://100.66.68.97:7842")).toMatchObject({ state: "lan", on: false });
  });

  it("shows checking before the socket connects", () => {
    expect(remoteAccess("")).toMatchObject({ state: "checking", on: false });
  });
});

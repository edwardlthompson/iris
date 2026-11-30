import { describe, expect, it } from "vitest";
import { remoteAccess } from "../www/onboarding-state.js";

describe("remoteAccess", () => {
  it("is on when the socket is on a Tailscale address", () => {
    expect(remoteAccess("ws://100.66.68.97:7842")).toMatchObject({ state: "tailscale", on: true });
  });

  it("explains the temporary tunnel address and still offers Tailscale", () => {
    expect(remoteAccess("wss://thumb.trycloudflare.com")).toMatchObject({
      state: "tunnel",
      on: false,
    });
  });

  it("says home Wi-Fi only on a LAN address", () => {
    const r = remoteAccess("ws://10.0.0.7:7842");
    expect(r).toMatchObject({ state: "lan", on: false });
    expect(r.text).toMatch(/home Wi-Fi/);
  });

  it("shows checking before the socket connects", () => {
    expect(remoteAccess("")).toMatchObject({ state: "checking", on: false });
  });
});

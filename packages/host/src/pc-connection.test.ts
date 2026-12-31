import { describe, expect, it } from "vitest";
import { isPcConnection } from "./control-auth.js";

describe("the PC's own connection", () => {
  it("is a loopback connection that did not come through the tunnel", () => {
    expect(isPcConnection({ headers: {}, remote: "127.0.0.1" })).toBe(true);
    expect(isPcConnection({ headers: {}, remote: "::1" })).toBe(true);
  });

  it("is not a phone on the home network", () => {
    expect(isPcConnection({ headers: {}, remote: "192.168.1.50" })).toBe(false);
  });

  it("is not a tunnel request, even though it arrives from loopback", () => {
    expect(isPcConnection({ headers: { "cf-ray": "8a1b-SJC" }, remote: "127.0.0.1" })).toBe(false);
  });
});

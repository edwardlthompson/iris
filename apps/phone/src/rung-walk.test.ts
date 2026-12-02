import { describe, expect, it } from "vitest";
import { walkFromLastGood } from "../www/rung-walk.js";

const first = { rung: "lan", ws: "ws://10.0.0.8:7842" };
const tunnel = { rung: "cf-tunnel", ws: "wss://a.example/x" };
const lan = { rung: "lan", ws: "ws://10.0.0.7:7842" };

describe("walkFromLastGood", () => {
  it("keeps the usual order when no rung worked last time", () => {
    expect(walkFromLastGood([first, tunnel, lan], "")).toEqual([first, tunnel, lan]);
    expect(walkFromLastGood([first, tunnel, lan], undefined)).toEqual([first, tunnel, lan]);
  });

  it("keeps the usual order when the last good rung is no longer offered", () => {
    expect(walkFromLastGood([first, tunnel, lan], "ws://10.9.9.9:7842")).toEqual([
      first,
      tunnel,
      lan,
    ]);
  });

  it("starts from the last good rung and wraps around to the rest", () => {
    expect(walkFromLastGood([first, tunnel, lan], lan.ws)).toEqual([lan, first, tunnel]);
    expect(walkFromLastGood([first, tunnel, lan], tunnel.ws)).toEqual([tunnel, lan, first]);
  });

  it("leaves the order alone when the last good rung is already first", () => {
    expect(walkFromLastGood([first, tunnel, lan], first.ws)).toEqual([first, tunnel, lan]);
  });

  it("skips entries without an address", () => {
    expect(walkFromLastGood([null, tunnel, { rung: "lan" }, lan], lan.ws)).toEqual([lan, tunnel]);
  });
});

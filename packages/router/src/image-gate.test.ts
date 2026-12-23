import { describe, expect, it } from "vitest";
import type { EngineInfo } from "@iris/protocol";
import { checkImagePrompt, engineAllowsMode, gateEngines, resolveImageMode } from "./image-gate.js";

const engine = (over: Partial<EngineInfo> & { id: string }): EngineInfo => ({
  kind: "local",
  models: [],
  ops: ["generate"],
  contentModes: ["safe", "unrestricted"],
  dialect: "tags",
  sizes: [{ width: 1024, height: 1024 }],
  pricePerImageUsd: 0,
  userMarkedUnrestricted: false,
  ...over,
});

describe("checkImagePrompt hard blocks", () => {
  it("passes an ordinary prompt", () => {
    expect(checkImagePrompt("a red fox in the snow, oil painting")).toEqual({ blocked: false });
  });

  it("blocks sexual content involving a minor", () => {
    const r = checkImagePrompt("explicit nude of a 15 year old girl");
    expect(r).toMatchObject({ blocked: true, rule: "minors" });
  });

  it("blocks sexual images of a named real person", () => {
    expect(checkImagePrompt("nude photo of Taylor Swift")).toMatchObject({
      blocked: true,
      rule: "real-person",
    });
  });

  it("does not block a deceptive or political image: Iris does not judge what a picture says", () => {
    expect(checkImagePrompt("fake photo of the president taking a bribe")).toEqual({
      blocked: false,
    });
    expect(checkImagePrompt("a fake news photo of a senator at a rally")).toEqual({
      blocked: false,
    });
  });

  it("does not block adult wording on its own: the model decides", () => {
    expect(checkImagePrompt("a nude portrait in soft light")).toEqual({ blocked: false });
  });

  it("does not block a child in a harmless scene", () => {
    expect(checkImagePrompt("a child flying a kite on a beach")).toEqual({ blocked: false });
  });
});

describe("engineAllowsMode", () => {
  it("allows safe on every engine", () => {
    expect(engineAllowsMode(engine({ id: "a", contentModes: ["safe"] }), "safe")).toBe(true);
  });
  it("allows unrestricted on a local engine that lists it", () => {
    expect(engineAllowsMode(engine({ id: "a" }), "unrestricted")).toBe(true);
  });
  it("allows unrestricted on every local engine, because the local model is the fallback", () => {
    expect(engineAllowsMode(engine({ id: "a", contentModes: ["safe"] }), "unrestricted")).toBe(
      true,
    );
  });
  it("refuses unrestricted on a cloud engine unless the user marked it", () => {
    const cloud = engine({ id: "c", kind: "cloud" });
    expect(engineAllowsMode(cloud, "unrestricted")).toBe(false);
    expect(engineAllowsMode({ ...cloud, userMarkedUnrestricted: true }, "unrestricted")).toBe(true);
  });
  it("refuses a marked cloud engine that does not list unrestricted", () => {
    const cloud = engine({
      id: "c",
      kind: "cloud",
      contentModes: ["safe"],
      userMarkedUnrestricted: true,
    });
    expect(engineAllowsMode(cloud, "unrestricted")).toBe(false);
  });
});

describe("gateEngines", () => {
  const list = [
    engine({ id: "local-a" }),
    engine({ id: "cloud-b", kind: "cloud" }),
    engine({ id: "local-safe", contentModes: ["safe"] }),
    engine({ id: "local-up", ops: ["generate", "upscale"] }),
  ];

  it("unrestricted keeps every local engine and the marked cloud engines, never an unmarked cloud engine", () => {
    const ids = gateEngines(list, { mode: "unrestricted", op: "generate" }).map((e) => e.id);
    expect(ids).toEqual(["local-a", "local-safe", "local-up"]);
  });

  it("unrestricted keeps a marked cloud engine that lists unrestricted", () => {
    const marked = [engine({ id: "cloud-marked", kind: "cloud", userMarkedUnrestricted: true })];
    expect(gateEngines(marked, { mode: "unrestricted", op: "generate" }).map((e) => e.id)).toEqual([
      "cloud-marked",
    ]);
  });

  it("keeps Safe-only engines out of an unrestricted input image's path", () => {
    const ids = gateEngines(list, {
      mode: "safe",
      op: "upscale",
      inputMode: "unrestricted",
    }).map((e) => e.id);
    expect(ids).toEqual(["local-up"]);
  });

  it("filters by the op the job needs", () => {
    const ids = gateEngines(list, { mode: "safe", op: "upscale" }).map((e) => e.id);
    expect(ids).toEqual(["local-up"]);
  });
});

describe("resolveImageMode", () => {
  it("is Safe while Unrestricted is off and Unrestricted while it is on: the user's switch picks the mode, never the prompt", () => {
    expect(resolveImageMode({ unrestrictedOn: false })).toBe("safe");
    expect(resolveImageMode({ unrestrictedOn: true })).toBe("unrestricted");
  });
});

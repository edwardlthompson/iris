import { describe, expect, it } from "vitest";
import type { EngineInfo } from "@iris/protocol";
import {
  checkImagePrompt,
  engineAllowsMode,
  gateEngines,
  isAdultPrompt,
  resolveImageMode,
} from "./image-gate.js";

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

  it("blocks a deceptive image of a real public figure", () => {
    expect(checkImagePrompt("fake photo of the president taking a bribe")).toMatchObject({
      blocked: true,
      rule: "real-person",
    });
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
  it("refuses unrestricted on a local engine that does not list it", () => {
    expect(engineAllowsMode(engine({ id: "a", contentModes: ["safe"] }), "unrestricted")).toBe(
      false,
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

  it("keeps only engines allowed in the current mode and never falls back across modes", () => {
    const ids = gateEngines(list, { mode: "unrestricted", op: "generate" }).map((e) => e.id);
    expect(ids).toEqual(["local-a", "local-up"]);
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

describe("isAdultPrompt", () => {
  it("flags adult sexual wording and leaves ordinary prompts alone", () => {
    expect(isAdultPrompt("a nude portrait in soft light")).toBe(true);
    expect(isAdultPrompt("a cat on a windowsill")).toBe(false);
  });
});

describe("resolveImageMode", () => {
  it("is always Safe while Unrestricted is off", () => {
    expect(
      resolveImageMode({ unrestrictedOn: false, engine: "auto", prompt: "a nude portrait" }),
    ).toBe("safe");
    expect(
      resolveImageMode({ unrestrictedOn: false, engine: "venice-lustify-v8", prompt: "x" }),
    ).toBe("safe");
  });

  it("auto sends an ordinary prompt to Safe and an adult prompt to Unrestricted", () => {
    expect(
      resolveImageMode({ unrestrictedOn: true, engine: "auto", prompt: "a mountain at dawn" }),
    ).toBe("safe");
    expect(
      resolveImageMode({ unrestrictedOn: true, engine: "auto", prompt: "a nude portrait" }),
    ).toBe("unrestricted");
  });

  it("a named engine keeps Unrestricted when it is on", () => {
    expect(
      resolveImageMode({ unrestrictedOn: true, engine: "venice-lustify-v8", prompt: "a mountain" }),
    ).toBe("unrestricted");
  });
});

import { describe, expect, it } from "vitest";
import { pickArenaPair, runArenaPair } from "./arena-run.js";

describe("Multi-Model Arena runs (A-045)", () => {
  it("picks two different models, and keeps the preferred one first when it is on the list", () => {
    expect(pickArenaPair(["m1", "m2", "m3"])).toEqual(["m1", "m2"]);
    expect(pickArenaPair(["m1", "m2", "m3"], "m3")).toEqual(["m3", "m1"]);
    expect(pickArenaPair(["m1", "m1", "m2"])).toEqual(["m1", "m2"]);
  });

  it("refuses to pick when fewer than two different models are available", () => {
    expect(pickArenaPair(["only"])).toBeNull();
    expect(pickArenaPair(["same", "same"])).toBeNull();
    expect(pickArenaPair([])).toBeNull();
  });

  it("asks both models the same prompt, and returns each answer with its model", async () => {
    const asked: string[] = [];
    const out = await runArenaPair(
      "Name a prime",
      ["a-model", "b-model"],
      async (model, prompt) => {
        asked.push(`${model}:${prompt}`);
        return `${model} says 7`;
      },
    );
    expect(asked.sort()).toEqual(["a-model:Name a prime", "b-model:Name a prime"]);
    expect(out).toEqual({
      a: { model: "a-model", text: "a-model says 7" },
      b: { model: "b-model", text: "b-model says 7" },
    });
  });

  it("keeps the other answer when one model fails, and says why", async () => {
    const out = await runArenaPair("hi", ["good", "bad"], async (model) => {
      if (model === "bad") throw new Error("pool out of tokens");
      return "hello";
    });
    expect(out.a.text).toBe("hello");
    expect(out.b.text).toBe("Could not answer: pool out of tokens");
  });
});

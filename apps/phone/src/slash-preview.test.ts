import { describe, expect, it } from "vitest";
import { slashPreview } from "../www/slash-preview.js";

const commands = [
  { name: "verify", description: "Verify before merge" },
  { name: "adr", description: "" },
];

describe("slash preview (Sprint 38, row 79)", () => {
  it("gives the description of the command the text starts with", () => {
    expect(slashPreview("/verify", commands)).toEqual({
      name: "verify",
      description: "Verify before merge",
    });
    expect(slashPreview("/verify the diff", commands)?.name).toBe("verify");
  });

  it("gives none for text that does not start with a slash", () => {
    expect(slashPreview("please verify", commands)).toBeNull();
    expect(slashPreview("  verify", commands)).toBeNull();
  });

  it("gives none for a command the repo does not have", () => {
    expect(slashPreview("/nosuch", commands)).toBeNull();
    expect(slashPreview("/", commands)).toBeNull();
  });

  it("gives an empty description for a command whose file has none", () => {
    expect(slashPreview("/adr", commands)).toEqual({ name: "adr", description: "" });
  });
});

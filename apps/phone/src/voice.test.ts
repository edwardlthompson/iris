import { describe, expect, it } from "vitest";
import { joinDictation } from "../www/voice.js";

describe("joinDictation", () => {
  it("adds the spoken words after existing text with a space", () => {
    expect(joinDictation("Check the build", "and the tests")).toBe("Check the build and the tests");
  });

  it("does not add a second space after a trailing space or newline", () => {
    expect(joinDictation("Check the build ", "now")).toBe("Check the build now");
    expect(joinDictation("Line one\n", "line two")).toBe("Line one\nline two");
  });

  it("starts the message cleanly when the box is empty", () => {
    expect(joinDictation("", "hello")).toBe("hello");
  });

  it("keeps the existing text when nothing was heard", () => {
    expect(joinDictation("keep me", "")).toBe("keep me");
  });
});

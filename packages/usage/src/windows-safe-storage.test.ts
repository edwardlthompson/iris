import { describe, expect, it } from "vitest";
import { isCursorSafeStorage } from "./windows-safe-storage.js";

describe("isCursorSafeStorage", () => {
  it("detects the encrypted prefix", () => {
    expect(isCursorSafeStorage("cursor-safe-storage:v1:abc")).toBe(true);
    expect(isCursorSafeStorage("eyJhbGciOiJIUzI1NiIs")).toBe(false);
  });
});

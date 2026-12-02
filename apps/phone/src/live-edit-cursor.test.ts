import { describe, expect, it } from "vitest";
import { nextFeedCursor } from "../www/live-edit-ui.js";

describe("Live view cursor", () => {
  it("takes the newest id the host has issued", () => {
    expect(nextFeedCursor(0, { feedHead: 42 })).toBe(42);
    expect(nextFeedCursor(42, { feedHead: 57 })).toBe(57);
  });

  it("keeps the cursor when the reply has no head", () => {
    expect(nextFeedCursor(42, {})).toBe(42);
    expect(nextFeedCursor(42, { feedHead: "x" })).toBe(42);
    expect(nextFeedCursor(42, undefined)).toBe(42);
  });

  it("resets to 0 when the host restarted and its head is behind the cursor", () => {
    expect(nextFeedCursor(50, { feedHead: 3 })).toBe(0);
  });

  it("stays put when nothing new has arrived", () => {
    expect(nextFeedCursor(42, { feedHead: 42 })).toBe(42);
  });
});

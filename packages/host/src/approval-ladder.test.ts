import { describe, expect, it } from "vitest";
import {
  APPROVAL_LEVELS,
  DEFAULT_APPROVAL_LEVEL,
  needsPhoneApproval,
  parseApprovalLevel,
  toolKind,
} from "./approval-ladder.js";

describe("approval ladder", () => {
  it("runs from the most autonomous level to the most careful, with Ask as the default", () => {
    expect(APPROVAL_LEVELS).toEqual(["turbo", "auto", "ask", "ultra"]);
    expect(DEFAULT_APPROVAL_LEVEL).toBe("ask");
  });

  it("never asks on Turbo", () => {
    for (const kind of ["read", "edit", "execute", "fetch", "other"]) {
      expect(needsPhoneApproval("turbo", kind)).toBe(false);
    }
  });

  it("Auto runs reads and edits, and asks before commands, network, delete, move and other tools", () => {
    expect(needsPhoneApproval("auto", "read")).toBe(false);
    expect(needsPhoneApproval("auto", "search")).toBe(false);
    expect(needsPhoneApproval("auto", "edit")).toBe(false);
    expect(needsPhoneApproval("auto", "execute")).toBe(true);
    expect(needsPhoneApproval("auto", "fetch")).toBe(true);
    expect(needsPhoneApproval("auto", "delete")).toBe(true);
    expect(needsPhoneApproval("auto", "move")).toBe(true);
    expect(needsPhoneApproval("auto", "other")).toBe(true);
  });

  it("Ask runs reads and thinking, and asks before edits and everything Auto asks", () => {
    expect(needsPhoneApproval("ask", "read")).toBe(false);
    expect(needsPhoneApproval("ask", "think")).toBe(false);
    expect(needsPhoneApproval("ask", "edit")).toBe(true);
    expect(needsPhoneApproval("ask", "execute")).toBe(true);
    expect(needsPhoneApproval("ask", "other")).toBe(true);
  });

  it("Ultra safe asks before every tool use, reads included", () => {
    for (const kind of [
      "read",
      "search",
      "think",
      "edit",
      "delete",
      "move",
      "execute",
      "fetch",
      "other",
    ]) {
      expect(needsPhoneApproval("ultra", kind)).toBe(true);
    }
  });

  it("treats a missing or unknown kind as other, so it is asked on every level but Turbo", () => {
    expect(toolKind(undefined)).toBe("other");
    expect(toolKind("switch_mode")).toBe("other");
    expect(needsPhoneApproval("ask", undefined)).toBe(true);
    expect(needsPhoneApproval("auto", "something-new")).toBe(true);
  });

  it("parses only the four level names", () => {
    expect(parseApprovalLevel("ultra")).toBe("ultra");
    expect(parseApprovalLevel("YOLO")).toBeNull();
    expect(parseApprovalLevel(undefined)).toBeNull();
  });
});

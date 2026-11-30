import { describe, expect, it } from "vitest";
import {
  APPROVAL_LEVELS,
  approvalRows,
  parseApprovalLevel,
  DEFAULT_APPROVAL,
} from "../www/approval-model.js";

describe("phone approval ladder", () => {
  it("lists the four rungs from most autonomous to most careful, with Ask as the default", () => {
    expect(APPROVAL_LEVELS).toEqual(["turbo", "auto", "ask", "ultra"]);
    expect(DEFAULT_APPROVAL).toBe("ask");
    expect(approvalRows(undefined, "cursor").find((r) => r.on)?.level).toBe("ask");
  });

  it("marks the rung in use and gives its label and hint", () => {
    const rows = approvalRows("auto", "cursor");
    expect(rows.filter((r) => r.on).map((r) => r.level)).toEqual(["auto"]);
    expect(rows[1]).toMatchObject({ level: "auto", label: "Auto" });
    expect(rows[1].hint).toMatch(/Asks before commands/);
  });

  it("shows what the leg cannot ask about on the rungs that have a limit", () => {
    const cursor = approvalRows("ask", "cursor");
    expect(cursor.find((r) => r.level === "ask")?.limit).toMatch(/Ask mode: reads run/);
    expect(cursor.find((r) => r.level === "turbo")?.limit).toBe("");
    expect(approvalRows("ultra", "antigravity").find((r) => r.level === "ask")?.limit).toMatch(
      /Plan mode: reads run and edits are refused/,
    );
    expect(approvalRows("ask", "grok").find((r) => r.level === "ultra")?.limit).toMatch(
      /Plain commands and reads run without asking/,
    );
  });

  it("ignores a level that is not on the ladder", () => {
    expect(parseApprovalLevel("yolo")).toBeNull();
    expect(parseApprovalLevel("ultra")).toBe("ultra");
    expect(approvalRows("bogus", "cursor").find((r) => r.on)?.level).toBe("ask");
  });
});

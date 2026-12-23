import { describe, expect, it } from "vitest";
import { writeFileGuardReason } from "./pool-guard-commands.js";

describe("the write_file refusal for an existing file", () => {
  it("names the line-range edit, the way to change part of a file that cannot be replaced whole", () => {
    const why = writeFileGuardReason("BUILD_PLAN.md", { existedBefore: true, mode: "overwrite" });
    expect(why).toContain("BUILD_PLAN.md already exists");
    expect(why).toContain("startLine and endLine");
    expect(why).toContain('mode "append"');
  });

  it("allows a new file and an append", () => {
    expect(writeFileGuardReason("new.md", { existedBefore: false, mode: "overwrite" })).toBeNull();
    expect(writeFileGuardReason("old.md", { existedBefore: true, mode: "append" })).toBeNull();
  });
});

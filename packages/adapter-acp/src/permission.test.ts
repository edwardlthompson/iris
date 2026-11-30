import { describe, expect, it } from "vitest";
import { pickPermissionOption } from "./permission.js";

describe("pickPermissionOption", () => {
  it("takes the once option for each decision, whatever the agent named it", () => {
    const cursor = [
      { optionId: "allow-once", kind: "allow_once" },
      { optionId: "allow-always", kind: "allow_always" },
      { optionId: "reject-once", kind: "reject_once" },
    ];
    expect(pickPermissionOption(cursor, "allow")?.optionId).toBe("allow-once");
    expect(pickPermissionOption(cursor, "reject")?.optionId).toBe("reject-once");

    const antigravity = [
      { optionId: "allow", kind: "allow_once" },
      { optionId: "deny", kind: "reject_once" },
    ];
    expect(pickPermissionOption(antigravity, "allow")?.optionId).toBe("allow");
    expect(pickPermissionOption(antigravity, "reject")?.optionId).toBe("deny");
  });

  it("falls back to the always option only when no once option is offered", () => {
    const onlyAlways = [{ optionId: "always", kind: "allow_always" }];
    expect(pickPermissionOption(onlyAlways, "allow")?.optionId).toBe("always");
    expect(pickPermissionOption(onlyAlways, "reject")).toBeNull();
  });

  it("returns null when nothing matches, so the caller cancels the request", () => {
    expect(pickPermissionOption([], "allow")).toBeNull();
    expect(pickPermissionOption([{ optionId: "x", kind: "other" }], "allow")).toBeNull();
  });

  it("matches common ids when an agent sends no kinds", () => {
    const bare = [{ optionId: "allow" }, { optionId: "reject" }];
    expect(pickPermissionOption(bare, "allow")?.optionId).toBe("allow");
    expect(pickPermissionOption(bare, "reject")?.optionId).toBe("reject");
  });
});

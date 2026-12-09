import { describe, expect, it } from "vitest";
import { stopTreeArgs } from "./voice-install.js";

describe("stopping the voice server", () => {
  it("ends the whole process tree on Windows, so the launcher's child does not keep the port", () => {
    expect(stopTreeArgs(54624, "win32")).toEqual(["/PID", "54624", "/T", "/F"]);
  });

  it("uses a plain kill of the pid on other systems", () => {
    expect(stopTreeArgs(54624, "linux")).toBeNull();
    expect(stopTreeArgs(54624, "darwin")).toBeNull();
  });
});

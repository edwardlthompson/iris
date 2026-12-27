import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { canDevicePerform, setDeviceScope } from "./device-scopes.js";

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-device-scopes-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("disconnecting or connecting a leg is an admin action", () => {
  it("refuses an executor device", () => {
    setDeviceScope("dev-exec", "executor", "Work laptop");
    expect(canDevicePerform("dev-exec", "leg_disconnect")).toBe(false);
    expect(canDevicePerform("dev-exec", "leg_connect")).toBe(false);
  });

  it("lets an admin device make the change", () => {
    setDeviceScope("dev-admin", "admin", "Phone");
    expect(canDevicePerform("dev-admin", "leg_disconnect")).toBe(true);
    expect(canDevicePerform("dev-admin", "leg_connect")).toBe(true);
  });
});

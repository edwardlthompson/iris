import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  canDeviceAccessBot,
  canDevicePerform,
  filterBotsForDevice,
  setDeviceScope,
} from "./device-scopes.js";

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

describe("single-bot guest access (bot_guest)", () => {
  it("allows only the granted bot and minimal messaging, denying admin/code/other bots", () => {
    setDeviceScope("dev-gf", "bot_guest", "Girlfriend Phone", ["chef-1"]);
    expect(canDevicePerform("dev-gf", "bots_list")).toBe(true);
    expect(canDevicePerform("dev-gf", "bot_run")).toBe(true);
    expect(canDevicePerform("dev-gf", "bot_thread")).toBe(true);
    expect(canDevicePerform("dev-gf", "document_get")).toBe(true);
    expect(canDevicePerform("dev-gf", "stt_cleanup")).toBe(true);
    // Denied by default:
    expect(canDevicePerform("dev-gf", "prompt")).toBe(false);
    expect(canDevicePerform("dev-gf", "shell_exec")).toBe(false);
    expect(canDevicePerform("dev-gf", "bot_save_bundle")).toBe(false);
    expect(canDevicePerform("dev-gf", "bot_delete")).toBe(false);
    expect(canDevicePerform("dev-gf", "bot_thread_clear")).toBe(false);
    expect(canDevicePerform("dev-gf", "device_remove")).toBe(false);
    expect(canDevicePerform("dev-gf", "device_scope_set")).toBe(false);
    expect(canDevicePerform("dev-gf", "save_leg_key")).toBe(false);
    expect(canDeviceAccessBot("dev-gf", "chef-1")).toBe(true);
    expect(canDeviceAccessBot("dev-gf", "argus-1")).toBe(false);
    const filtered = filterBotsForDevice("dev-gf", [
      { id: "chef-1", name: "Chef Bot" },
      { id: "argus-1", name: "Argus" },
    ]);
    expect(filtered.map((b) => b.id)).toEqual(["chef-1"]);
  });
});

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { killShellSession, listShellSessionRows, startShellSession } from "./pool-shells.js";

describe("the Tasks sheet's rows", () => {
  it("is an array, even with no shell session running", () => {
    expect(Array.isArray(listShellSessionRows())).toBe(true);
  });

  it("gives each shell session its id, command, running flag and exit code", () => {
    const started = startShellSession("echo rows_check", process.cwd());
    try {
      const row = listShellSessionRows().find((r) => r.id === started.id);
      expect(row).toBeDefined();
      expect(row?.command).toBe("echo rows_check");
      expect(typeof row?.running).toBe("boolean");
      expect(row?.exitCode === null || typeof row?.exitCode === "number").toBe(true);
    } finally {
      killShellSession(started.id);
    }
  });
});

describe("control sends those rows to the phone", () => {
  it("tasks_list and task_kill both answer with listShellSessionRows(), not the agent's text", () => {
    const control = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "control.ts"),
      "utf8",
    );
    expect(control).toMatch(/tasks_list_result", tasks: listShellSessionRows\(\)/);
    expect(control).not.toMatch(/tasks: listShellSessions\(\)/);
  });
});

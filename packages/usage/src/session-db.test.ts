import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { cursorStateDbPath, loadCursorSessionCreds } from "./session-db.js";

let dir = "";

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = "";
  delete process.env.CURSOR_SESSION_TOKEN;
  delete process.env.CURSOR_STATE_VSCDB;
});

describe("cursorStateDbPath", () => {
  it("honors CURSOR_STATE_VSCDB override", () => {
    expect(cursorStateDbPath({ CURSOR_STATE_VSCDB: "C:\\tmp\\state.vscdb" }, "C:\\home")).toBe(
      "C:\\tmp\\state.vscdb",
    );
  });
});

describe("loadCursorSessionCreds", () => {
  it("prefers CURSOR_SESSION_TOKEN env", async () => {
    process.env.CURSOR_SESSION_TOKEN = "env-token";
    const creds = await loadCursorSessionCreds(process.env, "C:\\none");
    expect(creds).toMatchObject({ accessToken: "env-token", source: "env" });
  });

  it("reads accessToken from state.vscdb", async () => {
    dir = mkdtempSync(join(tmpdir(), "iris-usage-db-"));
    const dbPath = join(dir, "state.vscdb");
    const db = new DatabaseSync(dbPath);
    db.exec("CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT)");
    db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)").run(
      "cursorAuth/accessToken",
      "db-token",
    );
    db.prepare("INSERT INTO ItemTable (key, value) VALUES (?, ?)").run(
      "cursorAuth/cachedEmail",
      "u@example.com",
    );
    db.close();
    process.env.CURSOR_STATE_VSCDB = dbPath;
    const creds = await loadCursorSessionCreds(process.env, dir);
    expect(creds).toMatchObject({
      accessToken: "db-token",
      email: "u@example.com",
      source: "state.vscdb",
    });
  });

  it("returns null when nothing is available", async () => {
    dir = mkdtempSync(join(tmpdir(), "iris-usage-empty-"));
    const missing = join(dir, "nope.vscdb");
    writeFileSync(join(dir, "keep"), "");
    process.env.CURSOR_STATE_VSCDB = missing;
    expect(await loadCursorSessionCreds(process.env, dir)).toBeNull();
  });
});

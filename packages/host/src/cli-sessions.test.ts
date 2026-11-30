import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCliSessionStore } from "./cli-sessions.js";

describe("CLI session store", () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-cli-sessions-"));
    file = join(dir, "cli-sessions.json");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps one session per leg and chat, and remembers it across store instances", () => {
    createCliSessionStore(file).set("cursor", "chat-a", "sess-1");
    createCliSessionStore(file).set("antigravity", "chat-a", "sess-2");
    const store = createCliSessionStore(file);
    expect(store.get("cursor", "chat-a")).toBe("sess-1");
    expect(store.get("antigravity", "chat-a")).toBe("sess-2");
    expect(store.get("cursor", "chat-b")).toBeNull();
  });

  it("forgets a chat's session, so the next prompt starts fresh", () => {
    const store = createCliSessionStore(file);
    store.set("cursor", "chat-a", "sess-1");
    store.forget("cursor", "chat-a");
    expect(store.get("cursor", "chat-a")).toBeNull();
  });

  it("treats a damaged file as empty instead of failing the prompt", () => {
    writeFileSync(file, "{not json", "utf8");
    const store = createCliSessionStore(file);
    expect(store.get("cursor", "chat-a")).toBeNull();
    store.set("cursor", "chat-a", "sess-9");
    expect(store.get("cursor", "chat-a")).toBe("sess-9");
  });
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendBotThread, readBotThread, setBotThreadVote } from "./bot-threads.js";

describe("B-004 setBotThreadVote", () => {
  const dirs: string[] = [];
  const origHome = process.env.IRIS_HOME;

  afterEach(() => {
    if (origHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = origHome;
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("persists and toggles thumbs up/down on a bot reply", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-vote-"));
    dirs.push(dir);
    process.env.IRIS_HOME = dir;

    appendBotThread("b1", { role: "user", text: "Hi" });
    appendBotThread("b1", { role: "bot", text: "Hello", ok: true });

    setBotThreadVote("b1", 1, "up");
    expect(readBotThread("b1")[1]?.vote).toBe("up");

    setBotThreadVote("b1", 1, "down");
    expect(readBotThread("b1")[1]?.vote).toBe("down");

    setBotThreadVote("b1", 1, null);
    expect(readBotThread("b1")[1]?.vote).toBeUndefined();
  });
});

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const boot = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "www", "boot.js"),
  "utf8",
);

// Codex 0.177.0 keeps a thread's live output when the user switches threads. The phone matches it: switching chats
// keeps the live reply of a turn still running, and only a switch to another repo starts the live stream over.
describe("switching chats while a turn runs", () => {
  it("clears the live stream only when the locked repo changes", () => {
    const calls = [...boot.matchAll(/clearLiveStream\(\)/g)];
    expect(calls).toHaveLength(1);
    const repoBranch = boot.slice(
      boot.indexOf('msg.type === "repos"'),
      boot.indexOf('msg.type === "repos"') + 800,
    );
    expect(repoBranch).toContain("prevRepoPath !== msg.lock.path");
    expect(repoBranch).toContain("clearLiveStream()");
  });

  it("feeds every agent event to the live stream, whichever chat is open", () => {
    const handler = boot.slice(boot.indexOf('msg.type === "agent_events"'));
    expect(handler.slice(0, 120)).toContain("pushAgentEvents(msg.events)");
  });
});

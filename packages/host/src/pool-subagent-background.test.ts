import { describe, expect, it } from "vitest";
import {
  backgroundSubagentStatus,
  setSubagentDoneSink,
  startBackgroundSubagent,
} from "./pool-subagent-background.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function waitUntil(check: () => boolean, ms = 2000): Promise<void> {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe("background subagents (A-043)", () => {
  it("returns an id at once, while the worker is still running", () => {
    const work = deferred<string>();
    const id = startBackgroundSubagent("explore", () => work.promise);
    expect(id).toMatch(/^bg-\d+$/);
    expect(backgroundSubagentStatus(id)).toMatchObject({ status: "running", role: "explore" });
    work.resolve("found it");
  });

  it("keeps the worker's answer once it is done, and tells the phone", async () => {
    const told: string[] = [];
    setSubagentDoneSink((s) => told.push(`${s.id}:${s.status}`));
    try {
      const work = deferred<string>();
      const id = startBackgroundSubagent("plan", () => work.promise);
      work.resolve("step one");
      await waitUntil(() => backgroundSubagentStatus(id)?.status === "done");
      expect(backgroundSubagentStatus(id)).toMatchObject({ status: "done", output: "step one" });
      expect(told).toContain(`${id}:done`);
    } finally {
      setSubagentDoneSink(null);
    }
  });

  it("keeps a failure as an error, with its message", async () => {
    const id = startBackgroundSubagent("general", () =>
      Promise.reject(new Error("model timed out")),
    );
    await waitUntil(() => backgroundSubagentStatus(id)?.status === "error");
    expect(backgroundSubagentStatus(id)?.output).toBe("model timed out");
  });

  it("keeps at most 4000 characters of an answer", async () => {
    const id = startBackgroundSubagent("general", async () => "x".repeat(9000));
    await waitUntil(() => backgroundSubagentStatus(id)?.status === "done");
    expect(backgroundSubagentStatus(id)?.output).toHaveLength(4000);
  });

  it("an unknown id has no status", () => {
    expect(backgroundSubagentStatus("bg-999999")).toBeNull();
  });
});

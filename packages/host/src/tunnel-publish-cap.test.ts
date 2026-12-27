import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addressFileFor } from "@iris/relay-core";
import { createGistPublisher, GIST_FILE_CAP, type GhRunner } from "./tunnel-publish.js";

const URL = "wss://quiet-river-example.trycloudflare.com";
const NOW = 1_790_000_000_000;

function tokenAt(i: number): string {
  return (i + 1).toString(16).padStart(32, "0");
}

function tokens(from: number, to: number): string[] {
  return Array.from({ length: to - from }, (_, k) => tokenAt(from + k));
}

/** A fake gist: a null file is removed, as GitHub does. `truncated` is what GitHub answers when a listing is cut short. */
function fakeGist(opts: { truncated?: boolean } = {}) {
  const files = new Map<string, string>();
  const run: GhRunner = async (_args, body) => {
    const sent = JSON.parse(body) as { files?: Record<string, { content: string } | null> };
    for (const [name, value] of Object.entries(sent.files ?? {})) {
      if (value === null) files.delete(name);
      else files.set(name, value.content);
    }
    return {
      ok: true,
      stdout: JSON.stringify({ id: "gist123", truncated: opts.truncated === true }),
      stderr: "",
    };
  };
  return { run, files };
}

describe("the gist stays under its file cap (Dec 2026: 810 devices, the listing stops at 300)", () => {
  it("publishes at most GIST_FILE_CAP device files, from the front of the list", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-gist-cap-"));
    try {
      const gist = fakeGist();
      const list = tokens(0, 300);
      const publisher = createGistPublisher({
        stateFile: join(dir, "gist-state.json"),
        deviceTokens: async () => list,
        run: gist.run,
        now: () => NOW,
      });
      const result = await publisher.publish(URL);
      expect(result.ok).toBe(true);
      expect(gist.files.size).toBe(GIST_FILE_CAP);
      expect(gist.files.has(addressFileFor(list[0]!))).toBe(true);
      expect(gist.files.has(addressFileFor(list[299]!))).toBe(false);
      expect(result.ok && result.published).toBe(GIST_FILE_CAP);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("clears the file of a device pushed past the cap, so no stale name stays in the gist", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-gist-cap-"));
    try {
      const gist = fakeGist();
      let list = tokens(0, 250);
      const publisher = createGistPublisher({
        stateFile: join(dir, "gist-state.json"),
        deviceTokens: async () => list,
        run: gist.run,
        now: () => NOW,
      });
      await publisher.publish(URL);
      list = tokens(100, 350);
      await publisher.publish(URL);
      expect(gist.files.size).toBe(GIST_FILE_CAP);
      expect(gist.files.has(addressFileFor(tokenAt(0)))).toBe(false);
      expect(gist.files.has(addressFileFor(tokenAt(349)))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("says when GitHub marks the listing truncated", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-gist-cap-"));
    try {
      const gist = fakeGist({ truncated: true });
      const publisher = createGistPublisher({
        stateFile: join(dir, "gist-state.json"),
        deviceTokens: async () => tokens(0, 3),
        run: gist.run,
        now: () => NOW,
      });
      const result = await publisher.publish(URL);
      expect(result.ok && result.truncated).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

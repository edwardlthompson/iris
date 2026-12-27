import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { QUEUE_LIMIT, QUEUE_STORAGE_KEY, loadQueue, saveQueue } from "../www/queue-store.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    raw: data,
  };
}

describe("queue store", () => {
  it("round-trips queued prompts through storage", () => {
    const store = memoryStorage();
    saveQueue(store, [
      { id: "q1", t: "first" },
      { id: "q2", t: "second" },
    ]);
    expect(loadQueue(store)).toEqual([{ t: "first" }, { t: "second" }]);
  });

  it("removes the saved copy when the queue is empty", () => {
    const store = memoryStorage({ [QUEUE_STORAGE_KEY]: '[{"t":"old"}]' });
    saveQueue(store, []);
    expect(store.raw.has(QUEUE_STORAGE_KEY)).toBe(false);
    expect(loadQueue(store)).toEqual([]);
  });

  it("returns an empty queue for missing, corrupt or non-array data", () => {
    expect(loadQueue(undefined)).toEqual([]);
    expect(loadQueue(memoryStorage())).toEqual([]);
    expect(loadQueue(memoryStorage({ [QUEUE_STORAGE_KEY]: "{not json" }))).toEqual([]);
    expect(loadQueue(memoryStorage({ [QUEUE_STORAGE_KEY]: '{"t":"x"}' }))).toEqual([]);
  });

  it("drops blank or malformed entries on load", () => {
    const store = memoryStorage({
      [QUEUE_STORAGE_KEY]: JSON.stringify([
        { t: "keep" },
        { t: "   " },
        null,
        { id: "x" },
        { t: 5 },
      ]),
    });
    expect(loadQueue(store)).toEqual([{ t: "keep" }]);
  });

  it("caps the saved queue at the limit", () => {
    const store = memoryStorage();
    const many = Array.from({ length: QUEUE_LIMIT + 10 }, (_, i) => ({ id: `q${i}`, t: `p${i}` }));
    saveQueue(store, many);
    expect(loadQueue(store)).toHaveLength(QUEUE_LIMIT);
  });

  it("tolerates storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadQueue(broken)).toEqual([]);
    expect(() => saveQueue(broken, [{ id: "q1", t: "x" }])).not.toThrow();
  });
});

describe("boot.js queue persistence", () => {
  const boot = readFileSync(join(www, "boot.js"), "utf8");

  it("restores the saved queue on load and saves it on every change", () => {
    expect(boot).toMatch(/from "\.\/queue-store\.js"/);
    expect(boot).toMatch(/queued = loadQueue\(localStorage\)/);
    expect(boot).toMatch(/function paintQueue\(\) \{\s*saveQueue\(localStorage, queued\);/);
  });

  it("keeps the queue when the socket closes", () => {
    // The close cleanup is the named function `gone`, which the close event and the keep-alive both run.
    const closeHandler = boot.slice(boot.indexOf("const gone = () => {"));
    const body = closeHandler.slice(0, closeHandler.indexOf("\n  };"));
    expect(body).not.toMatch(/queued = \[\]/);
    expect(body).toMatch(/queueRestorePending = queued\.length > 0/);
  });

  it("still clears the queue on explicit Stop, New chat and Unpair", () => {
    expect(boot).toMatch(/onStop: \(\) => \{[\s\S]*?queued = \[\];/);
    expect(boot).toMatch(/function startNewChat\(\) \{[\s\S]*?queued = \[\];/);
    expect(boot).toMatch(/function unpair\(\) \{[\s\S]*?queued = \[\];/);
  });

  it("keeps the saved pairing and the queue when the host fingerprint no longer matches", () => {
    // Permanent pairing (f2c6695): this branch reports the mismatch and keeps both the pairing and the queue.
    const start = boot.indexOf('msg.reason === "fingerprint_mismatch"');
    expect(start).toBeGreaterThan(-1);
    const block = boot.slice(start, boot.indexOf("return;", start));
    expect(block).toContain("keeping saved device pairing");
    expect(block).not.toMatch(/stopNativeLink|queued = \[\]/);
  });

  it("sends the restored queue only once the host reports idle", () => {
    expect(boot).toMatch(/queueRestorePending && !msg\.busy && !holdRun && !sending/);
  });
});

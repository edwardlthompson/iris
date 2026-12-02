import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { SeenStore } from "./release-watch.js";

/**
 * The releases the watch has handled, and the repos it has seeded, in one small JSON file. Nothing is forgotten: a
 * release that is still among the newest listed must never be celebrated a second time.
 */
export function createFileSeenStore(file: string): SeenStore {
  const seen = new Map<string, number>();
  const seeded = new Set<string>();
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as { seeded?: unknown; seen?: unknown };
    if (Array.isArray(saved.seeded)) {
      for (const repo of saved.seeded) if (typeof repo === "string") seeded.add(repo);
    }
    if (saved.seen && typeof saved.seen === "object") {
      for (const [key, at] of Object.entries(saved.seen as Record<string, unknown>)) {
        if (typeof at === "number") seen.set(key, at);
      }
    }
  } catch {
    /* no file yet, or one that cannot be read: start empty */
  }
  return {
    isSeeded: (repo) => seeded.has(repo),
    markSeeded: (repo) => {
      seeded.add(repo);
    },
    has: (key) => seen.has(key),
    add: (key, at) => {
      seen.set(key, at);
    },
    save: () => {
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(
          file,
          JSON.stringify({ seeded: [...seeded], seen: Object.fromEntries(seen) }, null, 2),
        );
      } catch {
        /* the next pass saves again */
      }
    },
  };
}

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TransportRung } from "./runtime.js";

export type PairCodeFile = {
  /** Rewrites the file with this code. Returns at once; the write waits for the writes before it. */
  publish: (code: string) => void;
  /** Resolves when every write so far has finished. */
  flush: () => Promise<void>;
};

/**
 * The file the PC's UI reads for its auto-pair (GET /pair-code.json on the UI port).
 * Writes run one after another, so an older code never lands after a newer one.
 */
export function createPairCodeFile(opts: {
  dir: string;
  port: number;
  rungs: () => TransportRung[];
  log?: ((line: string) => void) | undefined;
}): PairCodeFile {
  let queue: Promise<void> = Promise.resolve();
  return {
    publish: (code) => {
      const rungs = opts.rungs();
      queue = queue
        .then(async () => {
          const payload = JSON.stringify({
            code,
            ws: rungs[0]?.ws ?? `ws://127.0.0.1:${opts.port}`,
            rungs,
            ts: Date.now(),
          });
          await mkdir(opts.dir, { recursive: true });
          await writeFile(join(opts.dir, "pair-code.json"), payload, "utf8");
        })
        .catch((e) => opts.log?.(`pair-code file not written: ${String(e)}`));
    },
    flush: () => queue,
  };
}

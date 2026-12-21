import { existsSync, watch, type FSWatcher } from "node:fs";

export interface RoutineFsWatcher {
  watchPaths(entries: Array<{ routineId: string; path: string }>): void;
  closeAll(): void;
  readonly activeCount: number;
}

/**
 * Real-time OS `fs.watch` subscription with per-routine debounce for instant `file_change` triggers (C-003, #125).
 */
export function createRoutineFsWatcher(opts: {
  debounceMs?: number;
  onChange: (routineId: string, filePath: string) => void;
}): RoutineFsWatcher {
  const debounceMs = Math.max(50, opts.debounceMs ?? 250);
  const watchers = new Map<string, FSWatcher>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function closeAll(): void {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    for (const w of watchers.values()) {
      try {
        w.close();
      } catch {
        /* ignore close errors */
      }
    }
    watchers.clear();
  }

  return {
    watchPaths(entries) {
      closeAll();
      for (const e of entries) {
        if (!e.path || !existsSync(e.path)) continue;
        try {
          const w = watch(e.path, { persistent: false }, () => {
            const key = `${e.routineId}:${e.path}`;
            const prev = timers.get(key);
            if (prev) clearTimeout(prev);
            timers.set(
              key,
              setTimeout(() => {
                timers.delete(key);
                opts.onChange(e.routineId, e.path);
              }, debounceMs),
            );
          });
          w.on("error", () => {
            /* ignore transient OS watch errors */
          });
          watchers.set(`${e.routineId}:${e.path}`, w);
        } catch {
          /* unsupported path falls back to 30s polling */
        }
      }
    },
    closeAll,
    get activeCount() {
      return watchers.size;
    },
  };
}

/** File errors that clear on their own within a moment, on any platform. */
const CLEARS_ANYWHERE = new Set(["EBUSY", "EMFILE", "ENFILE"]);

/**
 * Windows answers with these while Defender, the search indexer or a build daemon still holds a file it has just
 * touched. Node reports the unmapped ones as UNKNOWN ("UNKNOWN: unknown error, open 'C:\\repo\\build.gradle.kts'").
 * On Linux and macOS the same codes mean a real permission problem, so they are not retried there.
 */
const CLEARS_ON_WINDOWS = new Set(["UNKNOWN", "EPERM", "EACCES"]);

export function isTransientFsError(
  err: unknown,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const code =
    typeof err === "object" && err !== null ? (err as { code?: unknown }).code : undefined;
  if (typeof code !== "string") return false;
  if (CLEARS_ANYWHERE.has(code)) return true;
  return platform === "win32" && CLEARS_ON_WINDOWS.has(code);
}

/**
 * Runs a file operation again when it failed with an error that clears by itself, waiting a little longer before each
 * try (60, 120, 240 ms by default). Any other error, and the error of the last try, is thrown as it came.
 */
export async function retryTransient<T>(
  run: () => Promise<T>,
  opts: {
    tries?: number;
    firstDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
    platform?: NodeJS.Platform;
  } = {},
): Promise<T> {
  const tries = Math.max(1, opts.tries ?? 4);
  const sleep =
    opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let delay = opts.firstDelayMs ?? 60;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (err) {
      if (attempt >= tries || !isTransientFsError(err, opts.platform)) throw err;
      await sleep(delay);
      delay *= 2;
    }
  }
}

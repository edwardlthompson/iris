// The Claude Code hook behind Iris's run card. Claude Code runs this on UserPromptSubmit, Stop and SessionEnd
// and passes the event as JSON on stdin. It updates one small marker file per session and prints nothing,
// so it cannot disturb the session it reports on.
import { applyHookEvent, claudeActivityDir, type HookInput } from "./claude-activity.js";

/** Longest the hook waits for input that never completes. A closed pipe ends the wait at once. */
const READ_LIMIT_MS = 1500;

/**
 * Reads the event from stdin. The event is taken as soon as its JSON is complete, or when the pipe closes.
 * A parent that leaves the pipe open must not hang the hook, and with it the session that runs it.
 */
function readEvent(): Promise<HookInput> {
  return new Promise((resolve) => {
    let raw = "";
    const parse = (): HookInput | null => {
      try {
        return JSON.parse(raw) as HookInput;
      } catch {
        return null;
      }
    };
    const finish = (input: HookInput | null): void => {
      clearTimeout(timer);
      resolve(input ?? {});
    };
    const timer = setTimeout(() => finish(parse()), READ_LIMIT_MS);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk: string) => {
      raw += chunk;
      const input = parse();
      if (input) finish(input);
    });
    process.stdin.on("end", () => finish(parse()));
    process.stdin.on("error", () => finish(null));
  });
}

async function main(): Promise<void> {
  try {
    const input = await readEvent();
    applyHookEvent(input, process.env.IRIS_ORIGIN ?? null, Date.now(), claudeActivityDir());
  } catch {
    /* a hook must never break the session it reports on */
  }
  process.exit(0);
}

void main();

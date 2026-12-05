// The Claude Code PermissionRequest hook. Claude Code runs this when it is about to show a permission prompt,
// with the event as JSON on stdin. It asks the running Iris host, and prints the phone's Allow or Deny. When
// Iris is not running, or the phone does not answer, it prints nothing, so Claude Code shows its own prompt.
import {
  askIrisPermission,
  permissionHookOutput,
  type PermissionHookInput,
} from "./permission-bridge.js";

const READ_LIMIT_MS = 2000;

function readEvent(): Promise<PermissionHookInput> {
  return new Promise((resolve) => {
    let raw = "";
    const parse = (): PermissionHookInput | null => {
      try {
        return JSON.parse(raw) as PermissionHookInput;
      } catch {
        return null;
      }
    };
    const finish = (input: PermissionHookInput | null): void => {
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
    const out = permissionHookOutput(await askIrisPermission(input));
    if (out) process.stdout.write(out);
  } catch {
    /* a hook must never break the session it guards; no output keeps Claude Code's own prompt */
  }
  process.exit(0);
}

void main();

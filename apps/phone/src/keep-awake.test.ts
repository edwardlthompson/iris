import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const www = join(here, "..", "www");
const activity = join(
  here,
  "..",
  "android",
  "app",
  "src",
  "main",
  "java",
  "com",
  "edwardlthompson",
  "iris",
  "MainActivity.java",
);
const main = readFileSync(activity, "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");

/** The body of the first void method called `name` in `source`, found by matching braces. Empty when none. */
function methodBody(source: string, name: string): string {
  const head = new RegExp(`void\\s+${name}\\s*\\([^)]*\\)\\s*\\{`).exec(source);
  if (!head) return "";
  const start = head.index + head[0].length;
  let depth = 1;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && --depth === 0) return source.slice(start, i);
  }
  return "";
}

describe("the Android app keeps the screen on while it is open", () => {
  it("imports WindowManager for the window flag", () => {
    expect(main).toMatch(/import android\.view\.WindowManager;/);
  });

  it("sets keep-screen-on when the activity resumes", () => {
    expect(methodBody(main, "onResume")).toMatch(
      /getWindow\(\)\.addFlags\(\s*WindowManager\.LayoutParams\.FLAG_KEEP_SCREEN_ON\s*\)/,
    );
  });

  it("clears it when the activity pauses, so the screen can sleep", () => {
    expect(methodBody(main, "onPause")).toMatch(
      /getWindow\(\)\.clearFlags\(\s*WindowManager\.LayoutParams\.FLAG_KEEP_SCREEN_ON\s*\)/,
    );
  });
});

describe("boot.js starts the wake lock and applies the Keep awake toggle at once", () => {
  it("imports the wake lock from its own module", () => {
    expect(boot).toMatch(/import \{[^}]*startKeepAwake[^}]*\} from "\.\/wake-lock\.js"/);
  });

  it("starts the wake lock when the page boots", () => {
    expect(boot).toMatch(/^startKeepAwake\(\);$/m);
  });

  it("passes the toggle to the wake lock, so a change takes effect without a reload", () => {
    expect(boot).toMatch(/onKeepAwake: setKeepAwakeEnabled/);
  });
});

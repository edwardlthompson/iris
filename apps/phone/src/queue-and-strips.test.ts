import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const boot = readFileSync(join(www, "boot.js"), "utf8");
const css = readFileSync(join(www, "css", "remote-b.css"), "utf8");

describe("Send holds the next prompt when queue is chosen", () => {
  it("treats a host-busy run (holdRun) like a run this phone sent", () => {
    expect(boot).toContain("const runGoing = sending || holdRun;");
    expect(boot).toMatch(/if \(runGoing && sendMode === "queue"\) \{\s*queued\.push/);
  });

  it("steers only after the queue branch has been skipped", () => {
    const queueAt = boot.indexOf('if (runGoing && sendMode === "queue")');
    const steerAt = boot.indexOf("sendPrompt(text, { steer: true })");
    expect(queueAt).toBeGreaterThan(-1);
    expect(steerAt).toBeGreaterThan(queueAt);
  });
});

describe("Chat and live view info bars", () => {
  for (const id of ["chatTabStrip", "paneTabStrip"]) {
    it(`${id} is 48px tall`, () => {
      const rule = css.match(new RegExp(`#${id} \\{[^}]*\\}`))?.[0] ?? "";
      expect(rule).toContain("height: 48px");
      expect(rule).toContain("box-sizing: border-box");
    });
  }

  it("gives every bar button a 44px tap target", () => {
    expect(css).toMatch(/#chatTabStrip button \{[^}]*min-height: 44px; min-width: 44px/);
    expect(css).toMatch(/#paneLiveBtn[^{]*\{[^}]*min-height: 44px; min-width: 44px/);
    expect(css).toMatch(/#chatTabStrip \.iconTitleBtn \{[^}]*min-width: 44px/);
  });
});

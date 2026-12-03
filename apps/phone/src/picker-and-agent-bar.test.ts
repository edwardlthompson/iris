import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const boot = readFileSync(join(www, "boot.js"), "utf8");
const css = readFileSync(join(www, "css", "remote-a.css"), "utf8");
const rule = (sel: string) => {
  const start = css.indexOf(`${sel} {`);
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
};

describe("opening a file from the picker", () => {
  const fn = /function requestFile\(name\) \{([\s\S]*?)\n\}/.exec(boot)?.[1] ?? "";

  it("leaves live mode, shows the pane, then asks the host for the file", () => {
    expect(fn).toContain("setLiveMode(false)");
    expect(fn).toContain('setMode("pane")');
    expect(fn.indexOf("setLiveMode(false)")).toBeLessThan(fn.indexOf('type: "file"'));
  });

  it("is the one path for picker, editor tabs and changed files", () => {
    expect(boot).toMatch(/function pickFile\(name\)[\s\S]*?requestFile\(name\)/);
    expect(boot).toMatch(/function focusEditor\(name\)[\s\S]*?requestFile\(name\)/);
    expect(boot).toContain("onOpen: requestFile");
  });
});

describe("the agent selection bar on a narrow screen", () => {
  it("scrolls sideways without clipping the first chips", () => {
    const bar = rule("#usageBar");
    expect(bar).toContain("overflow-x: auto");
    expect(bar).toContain("justify-content: safe center");
    expect(bar).toContain("touch-action: pan-x");
  });

  it("keeps chips full size instead of shrinking them", () => {
    expect(rule(".uChip")).toContain("flex: none");
  });
});

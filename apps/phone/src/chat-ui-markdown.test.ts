// @vitest-environment happy-dom
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { inlineMd } from "../www/chat-ui.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("coding chat markdown", () => {
  it("renders markdown links instead of raw chart brackets", () => {
    const html = inlineMd("See [the chart](https://example.com/chart) for details.");
    expect(html).toContain('class="chatLink"');
    expect(html).toContain('href="https://example.com/chart"');
    expect(html).toContain(">the chart</a>");
    expect(html).not.toContain("[the chart](");
  });

  it("keeps plain bracket labels when the link target is unsafe", () => {
    const html = inlineMd("[label](javascript:alert(1))");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("label");
  });

  it("does not linkify code spans", () => {
    const html = inlineMd("Use `[a](b)` literally.");
    expect(html).toContain("<code>[a](b)</code>");
    expect(html).not.toContain('class="chatLink"');
  });

  it("still renders bold and inline code alongside links", () => {
    const html = inlineMd("**Bold** and `code` plus [x](https://example.com)");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain('class="chatLink"');
  });

  it("escapes HTML before rendering, including inside link labels", () => {
    const html = inlineMd("[<img>](https://example.com)");
    expect(html).not.toContain("<img>");
    expect(html).toContain("&lt;img&gt;");
  });

  it("allows relative and mailto links", () => {
    expect(inlineMd("[a](/docs/x)")).toContain('href="/docs/x"');
    expect(inlineMd("[a](mailto:x@y.com)")).toContain('href="mailto:x@y.com"');
  });
});

describe("asset delivery", () => {
  it("sw.js cache version matches UI_VERSION", () => {
    const version = Number(
      readFileSync(join(www, "app-version.js"), "utf8").match(/UI_VERSION = (\d+)/)?.[1],
    );
    const sw = readFileSync(join(www, "sw.js"), "utf8");
    expect(sw).toContain(`iris-shell-v${version}`);
  });

  it("the chat renderer and stylesheet are precached by the service worker", () => {
    const sw = readFileSync(join(www, "sw.js"), "utf8");
    expect(sw).toContain("./chat-ui.js");
    expect(sw).toContain("./css/remote-a.css");
  });

  const publicDir = join(www, "..", "android", "app", "src", "main", "assets", "public");

  it.runIf(existsSync(publicDir))("Android bundled web assets match www", () => {
    for (const file of ["chat-ui.js", "sw.js", "app-version.js", "css/remote-a.css"]) {
      expect(readFileSync(join(publicDir, file), "utf8")).toBe(
        readFileSync(join(www, file), "utf8"),
      );
    }
  });
});

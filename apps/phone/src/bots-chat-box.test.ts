import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The Chatbots and Scheduled Bots text box. It was a one-line <input>: a form submits on Enter whatever the modifier, so
 * Shift+Enter sent the message, and no paragraph was possible. It is now a text area that grows upward, with the icons and
 * Send on a row of their own, the same shape as the coding chat's box. The key rule lives in composer-keys.js.
 */
const here = dirname(fileURLToPath(import.meta.url));
const www = resolve(here, "../www");
const js = readFileSync(resolve(www, "bots-tab.js"), "utf8");
const css = readFileSync(resolve(www, "css/bots-tab.css"), "utf8");
const sw = readFileSync(resolve(www, "sw.js"), "utf8");

describe("bots text box", () => {
  it("is a text area, so paragraphs and several lines fit", () => {
    expect(js).toMatch(/<textarea id="botsCompInput"/);
    expect(js).not.toMatch(/<input id="botsCompInput"/);
  });

  it("puts the icons and Send on a row under the text", () => {
    expect(js).toMatch(
      /<textarea id="botsCompInput"[\s\S]*?<div class="botsComposerActions">[\s\S]*?data-bt="mic"[\s\S]*?data-bt="photo"[\s\S]*?botsPrimaryBtn">Send<\/button>/,
    );
  });

  it("sends on Enter, and Shift+Enter or a touch screen's Enter makes a new line", () => {
    expect(js).toMatch(/import \{ composerKeyAction \} from "\.\/composer-keys\.js";/);
    expect(js).toMatch(/composerKeyAction\(ev, \{ touch/);
    expect(js).toMatch(/requestSubmit\(\)/);
  });

  it("grows upward with the text up to 42% of the screen, and keeps the newest line in view", () => {
    expect(js).toMatch(/function fitBotsComposer\(/);
    expect(js).toMatch(/window\.innerHeight \* 0\.42/);
    expect(js).toMatch(/ev\.target\.id === "botsCompInput"/);
    expect(js).toMatch(/thread\.scrollTop = thread\.scrollHeight/);
  });

  it("is one frame with the text area inside it, and the Send row below", () => {
    const frame = /\.botsComposer \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(frame).toMatch(/border:\s*1px solid/);
    expect(frame).toMatch(/border-radius:\s*14px/);
    const area = /\.botsComposer textarea \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(area).toMatch(/border:\s*0;/);
    expect(area).toMatch(/background:\s*transparent;/);
    expect(area).toMatch(/max-height:\s*42vh;/);
    expect(css).toMatch(/\.botsComposerActions \{[^}]*display:\s*flex;/);
  });

  it("ships the key module in the offline cache", () => {
    expect(sw).toContain('"./composer-keys.js"');
  });
});

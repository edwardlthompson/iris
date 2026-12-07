import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderRichBody } from "../www/bots-thread-html.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (file: string) => readFileSync(join(www, file), "utf8");

describe("the bot composer takes pictures and sends them with the message", () => {
  const tab = read("bots-tab.js");

  it("draws a picture button, a hidden file input and the strip of pictures to send", () => {
    expect(tab).toContain('data-bt="photo"');
    expect(tab).toMatch(/id="botsImgFile"[^>]*accept="image\/\*"/);
    expect(tab).toContain('id="botsPhotoStrip"');
    expect(tab).toContain('data-bt="dropPhoto"');
  });

  it("opens the file picker from the button and reads each picture with readPhoto", () => {
    expect(tab).toContain('act === "photo"');
    expect(tab).toContain("readPhoto(file)");
  });

  it("sends the pictures with the message, and lets a picture alone be a message", () => {
    expect(tab).toMatch(/if \(\(!text && !pendingPictures\.length\) \|\| !selectedId\) return;/);
    expect(tab).toContain("actions.onRunBot(selectedId, text, images)");
  });

  it("hides the strip when it is empty", () => {
    expect(read("css/bots-tab.css")).toMatch(/\.botsPhotoStrip:empty \{[^}]*display:\s*none/);
  });

  it("renders markdown links and bare URLs as clickable botLink anchors", () => {
    const html = renderRichBody(
      "See [Census](https://census.gov/pr) and https://example.com/data.",
    );
    expect(html).toContain('<a class="botLink" href="https://census.gov/pr"');
    expect(html).toContain(">Census</a>");
    expect(html).toContain('<a class="botLink" href="https://example.com/data"');
    expect(html).toContain(">https://example.com/data</a>.");
  });
});

describe("the phone sends the pictures in bot_run", () => {
  it("onRunBot passes the pictures on, so bot_run always carries the list (empty when there are none)", () => {
    const boot = read("boot.js");
    expect(boot).toMatch(/onRunBot: \(id, text, images = \[\]\) =>/);
    expect(boot).toContain('JSON.stringify({ type: "bot_run", id, text, images })');
  });
});

describe("the service worker caches the new module", () => {
  it("lists photo-shrink.js in the precache", () => {
    expect(read("sw.js")).toContain('"./photo-shrink.js"');
  });
});

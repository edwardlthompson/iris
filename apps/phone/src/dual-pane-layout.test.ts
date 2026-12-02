import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const remoteB = readFileSync(join(www, "css", "remote-b.css"), "utf8");

/** The grid-template-rows declaration of the portrait dual-pane rule (the first rule that sets it). */
function portraitRows(): string {
  const start = remoteB.indexOf("body.tablet-dash.dual-pane main {");
  expect(start).toBeGreaterThan(-1);
  const body = remoteB.slice(start, remoteB.indexOf("}", start));
  const m = /grid-template-rows:\s*([^;]+);/.exec(body);
  expect(m).not.toBeNull();
  return m![1].trim();
}

describe("dual pane at phone width", () => {
  it("caps the chat share at 60% of the pane height", () => {
    // The chat track's maximum is the split variable, but never above 60%.
    expect(portraitRows()).toMatch(/^minmax\(120px,\s*min\(var\(--dual-split,\s*60%\),\s*60%/);
  });

  it("leaves the Live feed at least 240 px", () => {
    expect(portraitRows()).toMatch(/minmax\(240px,\s*1fr\)$/);
  });

  it("keeps the feed row in the 240 px floor when the chat is capped", () => {
    // The chat track also yields 254 px (feed 240 px + the 14 px handle) to the feed.
    expect(portraitRows()).toMatch(/calc\(100% - 254px\)/);
  });
});

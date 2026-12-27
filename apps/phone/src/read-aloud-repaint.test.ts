import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const liveEdit = readFileSync(resolve(here, "../www/live-edit-ui.js"), "utf8");

/**
 * Turning read aloud on must redraw the Live filter panel. The Normal speed and Keep up choices are drawn only while read
 * aloud is on, so a switch that does not redraw leaves them hidden until some other repaint happens. The change handler
 * sits inside a closure, so this reads its source, as the other phone tests do.
 */
describe("read aloud switch redraws the Live panel", () => {
  it("redraws the panel in the same handler that turns read aloud on or off", () => {
    const at = liveEdit.indexOf('t.matches?.("[data-le-tts-on]")');
    expect(at).toBeGreaterThan(-1);
    const next = liveEdit.indexOf("if (t.matches?.(", at + 1);
    const branch = liveEdit.slice(at, next);
    expect(branch).toContain("setSpeakOn(t.checked);");
    expect(branch).toContain("renderLiveEditPane(el, null);");
  });
});

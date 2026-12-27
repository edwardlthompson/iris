import { describe, expect, it } from "vitest";
import { speechPanelHtml } from "../www/live-speech.js";
import { KEEP_UP_CPS } from "../www/stream-reveal.js";
import { readTtsSettings } from "../www/tts-voices.js";

/**
 * With read aloud on, the Live view offers two reading speeds: Normal speed, and Keep up at 32 characters a second. They are
 * one choice, so exactly one is checked. With read aloud off, neither is shown.
 */

function paceInputs(html: string): string[] {
  return [...html.matchAll(/<input[^>]*data-le-tts-pace[^>]*>/g)].map((m) => m[0]);
}

describe("read aloud reading speed choice", () => {
  const settings = readTtsSettings();

  it("offers Normal speed and Keep up as two radio options while read aloud is on", () => {
    const html = speechPanelHtml({ on: true, catchUp: false, settings, native: false });
    const inputs = paceInputs(html);
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toContain('type="radio"');
    expect(inputs[0]).toContain('value="normal"');
    expect(inputs[1]).toContain('value="keepup"');
    expect(html).toContain("Normal speed");
    expect(html).toContain(`Keep up · ${KEEP_UP_CPS} characters a second`);
  });

  it("checks Normal speed by default and Keep up once it is chosen", () => {
    const normal = paceInputs(
      speechPanelHtml({ on: true, catchUp: false, settings, native: false }),
    );
    expect(normal[0]).toMatch(/\schecked/);
    expect(normal[1]).not.toMatch(/\schecked/);

    const keepUp = paceInputs(speechPanelHtml({ on: true, catchUp: true, settings, native: true }));
    expect(keepUp[0]).not.toMatch(/\schecked/);
    expect(keepUp[1]).toMatch(/\schecked/);
  });

  it("shows neither option while read aloud is off", () => {
    const html = speechPanelHtml({ on: false, catchUp: true, settings, native: false });
    expect(paceInputs(html)).toHaveLength(0);
    expect(html).not.toContain("Keep up ·");
  });

  it("keeps the read aloud switch on the Android app's own panel too", () => {
    const html = speechPanelHtml({ on: true, catchUp: false, settings, native: true });
    expect(html).toContain("data-le-tts-on");
    expect(paceInputs(html)).toHaveLength(2);
  });
});

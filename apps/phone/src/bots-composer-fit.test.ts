import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The bots composer is a row of mic, photo, text box and Send. The text box has an intrinsic minimum width, so without
 * min-width: 0 it keeps that width and pushes Send past the right edge of a phone (measured at 360 px: Send ended at
 * 404 px). These rules keep Send on the screen at 320 to 412 px.
 */
const css = readFileSync(new URL("../www/css/bots-tab.css", import.meta.url), "utf8");

describe("bots composer fits the phone's width", () => {
  it("lets the text box shrink below its intrinsic width", () => {
    const rule = /\.botsComposer input \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/min-width:\s*0\b/);
    expect(rule).toMatch(/flex:\s*1\s+1\s+0/);
  });

  it("keeps the mic, photo and Send buttons at their own width", () => {
    const rule = /\.botsComposer > button \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/flex:\s*none/);
  });
});

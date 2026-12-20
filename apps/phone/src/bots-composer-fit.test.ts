import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The bots composer is a text box, with a row under it that holds mic, photo and Send. The text box has an intrinsic
 * minimum width, so without min-width: 0 it keeps that width and pushes the row past the right edge of a phone (measured
 * at 360 px: Send ended at 404 px). These rules keep the row on the screen at 320 to 412 px.
 */
const css = readFileSync(new URL("../www/css/bots-tab.css", import.meta.url), "utf8");

describe("bots composer fits the phone's width", () => {
  it("lets the text box shrink below its intrinsic width", () => {
    const rule = /\.botsComposer textarea \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/min-width:\s*0\b/);
    expect(rule).toMatch(/(?:^|[\s;])width:\s*100%/);
  });

  it("keeps the mic, photo and Send buttons at their own width", () => {
    const rule = /\.botsComposerActions > button \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/flex:\s*none/);
  });
});

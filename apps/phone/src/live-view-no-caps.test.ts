import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const remoteB = readFileSync(join(www, "css", "remote-b.css"), "utf8");

/** The declarations of the rule whose selector is exactly `selector`. Empty when there is no such rule. */
function declarationsOf(selector: string): string {
  const start = remoteB.indexOf(`\n${selector} {`);
  if (start < 0) return "";
  return remoteB.slice(start, remoteB.indexOf("}", start));
}

describe("live view CSS does not cap what it shows", () => {
  it("does not cap the height of an edit body", () => {
    expect(declarationsOf(".as-body")).not.toBe("");
    expect(declarationsOf(".as-body")).not.toMatch(/max-height/);
  });

  it("lets the browser skip drawing items that are off screen", () => {
    expect(declarationsOf(".as")).not.toBe("");
    expect(declarationsOf(".as")).toMatch(/content-visibility:\s*auto/);
  });

  it("fades in an item only when it arrives, not on every repaint", () => {
    expect(declarationsOf(".as")).not.toMatch(/animation:/);
    expect(declarationsOf(".as-edit")).not.toMatch(/animation:/);
    expect(declarationsOf(".as.fresh")).toMatch(/animation:\s*fxIn/);
  });

  it("keeps the Show all pill at a 44 px touch target", () => {
    expect(declarationsOf("#paneLiveView .leShowAll")).toMatch(/min-height:\s*44px/);
  });

  it("gives the pill 2 px of air above and below, so the bar grows by about 4 px while the pill shows", () => {
    expect(declarationsOf("#paneLiveView .leShowAll")).toMatch(/margin:\s*2px 0/);
  });
});

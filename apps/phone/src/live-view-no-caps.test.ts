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

  it("keeps the pill inside the bar with no vertical margin, so the bar never grows while the pill shows", () => {
    const pill = declarationsOf("#paneLiveView .leShowAll");
    expect(pill).toMatch(/height:\s*44px/);
    expect(pill).toMatch(/margin:\s*0 0 0 auto/);
  });

  it("matches the run card's Stop button to the Show all pill at 44 px", () => {
    expect(declarationsOf("#runPin .runStop")).toMatch(/min-height:\s*44px/);
    expect(declarationsOf("#paneLiveView .leShowAll")).toMatch(/height:\s*44px/);
  });

  it("keeps the foot and the run card at the same bar height", () => {
    expect(declarationsOf("#paneLiveView .leFoot")).toMatch(/min-height:\s*var\(--foot-bar-h\)/);
    expect(declarationsOf("#runPin .runCard")).toMatch(/min-height:\s*var\(--foot-bar-h\)/);
  });

  it("never locks the Live view filter dropdown drawer (.leFilter) to a single button height", () => {
    const ux = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    expect(ux).not.toMatch(/#paneLiveView \.leFilter\s*\{[^}]*height:\s*var\(--ui-btn-h\)/);
    expect(ux).not.toMatch(/#paneLiveView \.leFilter\s*,/);
  });
});

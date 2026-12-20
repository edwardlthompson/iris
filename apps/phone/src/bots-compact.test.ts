import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, "../www/css/bots-tab.css"), "utf8");

// The Bots page on a phone should spend its height on the conversation. Each rule guards a source of dead space that was
// measured on device 8bf09993: a 209px header with the back button on its own row, a 96px band under the composer from
// the safe-area inset counted twice, and a 44px header row on every reply.
describe("bots page on a phone is compact", () => {
  const mobile = css.slice(css.indexOf("@media (max-width: 720px)"));
  const replyBlock = css.slice(css.lastIndexOf("@media (max-width: 720px)"));

  it("puts the header in one row: back, name and model, then the actions", () => {
    expect(mobile).toMatch(/\.botsHead \{[^}]*display: flex;[^}]*align-items: center;/);
    expect(mobile).toMatch(/\.botsHeadAct \{[^}]*display: flex;/);
  });

  it("keeps 44px touch targets for the header actions and the composer", () => {
    expect(mobile).toMatch(/\.botsHeadAct \.botsBtn \{[^}]*min-height: 44px;/);
    expect(mobile).toMatch(
      /\.botsComposer textarea,\s*\.botsMicBtn,\s*\.botsComposer \.botsPrimaryBtn \{[^}]*min-height: 44px;/,
    );
  });

  it("does not add the safe-area inset twice under the composer", () => {
    expect(mobile).toMatch(/#botsView\.mobile-detail \.botsMain \{[^}]*padding-bottom: 0;/);
    expect(mobile).not.toMatch(/#botsView\.mobile-detail \.botsMain \{[^}]*safe-area-inset-bottom/);
    expect(mobile).not.toMatch(/\.botsComposer \{[^}]*safe-area-inset-bottom/);
  });

  it("gives each reply action a 44px hit area around a smaller visual", () => {
    expect(replyBlock).toMatch(
      /#botsView \.botsShareMsg,\s*#botsView \.botsSpeakMsg \{[^}]*min-height: 24px;/,
    );
    expect(replyBlock).toMatch(
      /#botsView \.botsShareMsg::after,\s*#botsView \.botsSpeakMsg::after \{[^}]*position: absolute;[^}]*inset: -10px -6px;/,
    );
  });
});

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, "../www/css/bots-tab.css"), "utf8");

describe("bot settings sheet scrolling and mobile reply wrapping", () => {
  it("caps and scrolls .botsMoreSheet so Bot settings is always reachable on phones", () => {
    const block = /\.botsMoreSheet\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(block).toContain("max-height:");
    expect(block).toContain("overflow-y: auto");
    expect(css).toMatch(/\.botsMoreSheet\s*>\s*\*\s*\{[^}]*flex-shrink:\s*0/);
  });

  it("wraps reply headers and actions instead of squashing the sender name or overflowing", () => {
    const meta = /\.bmMeta\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const act = /\.bmAct\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(meta).toContain("flex-wrap: wrap");
    expect(act).toContain("flex-wrap: wrap");
    expect(act).not.toContain("flex: none");
    expect(css).toMatch(/#botsView \.bmMeta\s*\{[^}]*flex-direction:\s*column/);
    expect(css).toMatch(/\.botsThread\s*\{[^}]*overflow-x:\s*hidden/);
    expect(css).toMatch(/\.botMsg\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it("keeps code blocks and tables bounded inside bot reply bubbles", () => {
    expect(css).toMatch(/\.mdTableWrap\s*\{[^}]*max-width:\s*100%/);
    expect(css).toMatch(/\.botMsg pre\.agPre,\s*\.agMsg pre\.agPre\s*\{[^}]*max-width:\s*100%/);
  });
});

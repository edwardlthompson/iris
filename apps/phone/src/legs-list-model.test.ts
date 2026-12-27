import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  legRowHtml,
  legsListHtml,
  localRowHtml,
  localSortChipsHtml,
  sortLocalModels,
} from "../www/legs-list-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

const claude = {
  id: "claude",
  label: "Claude Code",
  connected: true,
  enabled: true,
  disconnectable: true,
  model: "claude.ai",
};
const aider = {
  id: "aider",
  label: "Aider (DeepSeek)",
  connected: false,
  enabled: false,
  disconnectable: true,
  setup: "pip install aider-chat && set DEEPSEEK_API_KEY.",
};
const grok = {
  id: "grok",
  label: "Grok Build",
  connected: false,
  enabled: false,
  disconnectable: true,
  disconnected: true,
  setup: "Disconnected in Iris. Connect it in the Legs sheet to use it again.",
};

const installed = {
  id: "qwen-27b",
  label: "Qwen 3.5 27B",
  aaScore: 32.2,
  backrestScore: 100,
  vramGb: 18,
  diskGb: 17.5,
  installed: true,
  feasible: true,
  isBestFallback: true,
  source: "ollama",
};
const fits = {
  id: "gemma",
  label: "Gemma 4 26B-A4B",
  aaScore: 19.3,
  backrestScore: 89.4,
  vramGb: 16,
  diskGb: 15.5,
  installed: false,
  feasible: true,
  source: "huggingface",
};
const tooBig = {
  id: "huge",
  label: "Huge 400B",
  aaScore: 40,
  backrestScore: 60,
  vramGb: 300,
  diskGb: 250,
  installed: false,
  feasible: false,
  source: "huggingface",
};

describe("a leg row keeps its action in the same row", () => {
  it("puts the red Disconnect after the leg's pick button, inside one row", () => {
    const html = legRowHtml(claude, { autoMode: true, activeLeg: "claude" });
    expect(html.startsWith('<div class="optRow legRow">')).toBe(true);
    expect(html).toContain('data-leg="claude"');
    expect(html).toContain(
      '<button type="button" class="legAct disconnect" data-leg-disconnect="claude">Disconnect</button>',
    );
    expect(html.indexOf("data-leg-disconnect")).toBeGreaterThan(html.indexOf('data-leg="claude"'));
    expect(html.endsWith("</div>")).toBe(true);
  });

  it("gives a leg the owner disconnected a green Connect in the same slot", () => {
    const html = legRowHtml(grok, { autoMode: true, activeLeg: null });
    expect(html).toContain(
      '<button type="button" class="legAct connect" data-leg-connect="grok">Connect</button>',
    );
    expect(html).not.toContain("data-leg-disconnect");
    expect(html).toContain('<span class="dot bad"></span>');
  });

  it("gives a leg that is not connected yet a red Disconnect too", () => {
    const html = legRowHtml(aider);
    expect(html).toContain('data-leg-disconnect="aider"');
    expect(html).toContain('<span class="dot bad"></span>');
  });

  it("keeps the status dot green when connected and red when not", () => {
    expect(legRowHtml(claude)).toContain('<span class="dot ok"></span>');
    expect(legRowHtml(aider)).toContain('<span class="dot bad"></span>');
  });

  it("keeps an empty slot of the same width for a leg that cannot be disconnected", () => {
    const html = legRowHtml({ id: "x", label: "X", connected: true, enabled: true });
    expect(html).toContain('<span class="legAct spacer" aria-hidden="true"></span>');
    expect(html).not.toContain("data-leg-disconnect");
  });

  it("escapes names and setup text", () => {
    const html = legRowHtml({
      id: "a",
      label: "<img src=x onerror=alert(1)>",
      connected: true,
      enabled: true,
      disconnectable: true,
    });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
});

describe("the Legs sheet is one list", () => {
  it("lists live legs first in name order, then the disconnected ones, with no folded section", () => {
    const html = legsListHtml({
      legs: [grok, claude, aider],
      localModels: [],
      autoMode: true,
      activeLeg: "claude",
    });
    expect(html).not.toContain("<details");
    expect(html).not.toContain("legs-off");
    const aiderAt = html.indexOf('data-leg="aider"');
    const claudeAt = html.indexOf('data-leg="claude"');
    const grokAt = html.indexOf('data-leg-connect="grok"');
    expect(aiderAt).toBeGreaterThan(-1);
    expect(aiderAt).toBeLessThan(claudeAt);
    expect(claudeAt).toBeLessThan(grokAt);
  });

  it("puts local models in the same row design, with no table", () => {
    const html = legsListHtml({
      legs: [claude],
      localModels: [installed, fits, tooBig],
      autoMode: true,
    });
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<thead");
    expect(html).toContain('class="optRow legRow"');
    expect(html).toContain('class="legMetricsHead"');
    expect(html).toContain("32.2");
    expect(html).toContain("18 GB");
    expect(html).toContain("27B");
  });

  it("says No legs when there are none and no local models", () => {
    expect(legsListHtml({ legs: [], localModels: [] })).toContain("No legs");
  });
});

describe("a local model row lines up with the legs", () => {
  it("puts Uninstall (red) in the action slot for an installed model", () => {
    const html = localRowHtml(installed);
    expect(html.startsWith('<div class="optRow legRow">')).toBe(true);
    expect(html).toContain(
      '<button type="button" class="legAct remove" data-uninstall-local="qwen-27b">Uninstall</button>',
    );
    expect(html).toContain("Installed ✓");
    expect(html).toContain('<span class="dot ok"></span>');
  });

  it("puts Install (green) in the slot for a model that fits", () => {
    const html = localRowHtml(fits);
    expect(html).toContain(
      '<button type="button" class="legAct install" data-install-local="gemma">Install</button>',
    );
    expect(html).toContain('<span class="dot bad"></span>');
  });

  it("shows Too big as a plain label in the same slot, not as a button", () => {
    const html = localRowHtml(tooBig);
    expect(html).toContain('<span class="legAct off">Too big</span>');
    expect(html).not.toContain("<button");
  });

  it("shows fixed-width metric columns with Params under the name", () => {
    const html = localRowHtml(installed);
    expect(html).toContain('<span class="sub legMetrics">');
    expect(html).toContain('<span class="legCell"><span class="legCellK">Params </span>27B</span>');
    expect(html).toContain('<span class="legCell"><span class="legCellK">AA </span>32.2</span>');
    expect(html).toContain('<span class="legCell"><span class="legCellK">Est </span>100</span>');
    expect(html).toContain('<span class="legCell"><span class="legCellK">VRAM </span>18 GB</span>');
    expect(html).toContain(
      '<span class="legCell"><span class="legCellK">Disk </span>17.5 GB</span>',
    );
    expect(
      localRowHtml({ ...installed, label: "Meta: Muse Glimmer 1.5", paramsB: 29.78 }),
    ).toContain('<span class="legCellK">Params </span>30B</span>');
  });

  it("sorts by AA, highest first, by default", () => {
    expect(sortLocalModels([fits, installed, tooBig], "aa", "desc").map((m) => m.id)).toEqual([
      "huge",
      "qwen-27b",
      "gemma",
    ]);
    expect(sortLocalModels([fits, installed, tooBig], "disk", "asc").map((m) => m.id)).toEqual([
      "gemma",
      "qwen-27b",
      "huge",
    ]);
  });

  it("offers sort chips in place of the column headers, marking the active one", () => {
    const chips = localSortChipsHtml("aa", "desc");
    expect(chips).toContain('data-local-sort="aa"');
    expect(chips).toContain("AA ▼");
    expect(chips).toContain('data-local-sort="disk"');
    expect(chips).not.toContain("<th");
  });
});

describe("every row is one bar, the same on or off", () => {
  it("builds each row as one bar: the pick, then the state, then the action", () => {
    for (const leg of [claude, aider, grok]) {
      const html = legRowHtml(leg, { autoMode: true, activeLeg: "claude" });
      expect(html.startsWith('<div class="optRow legRow">')).toBe(true);
      expect(html.endsWith("</div>")).toBe(true);
      expect(html.indexOf("legPick")).toBeLessThan(html.indexOf("legState"));
      expect(html.indexOf("legState")).toBeLessThan(html.indexOf("legAct"));
    }
  });

  it("uses no generic option button, so the bar is the row's own and cannot split from its action", () => {
    // "optRow" is the row itself; only a bare "opt" class (the old option button) is forbidden.
    expect(legRowHtml(claude, { autoMode: true, activeLeg: "claude" })).not.toMatch(
      /class="opt[ "]/,
    );
    expect(legRowHtml(grok)).not.toMatch(/class="opt[ "]/);
    expect(localRowHtml(installed)).not.toMatch(/class="opt[ "]/);
  });

  it("shows the leg in use as an Active tag with its blue tick, right beside its red Disconnect", () => {
    expect(legRowHtml(claude, { autoMode: true, activeLeg: "claude" })).toContain(
      '<span class="legState"><span class="tag">Active</span><span class="legTick" aria-hidden="true">✓</span></span>' +
        '<button type="button" class="legAct disconnect" data-leg-disconnect="claude">Disconnect</button>',
    );
  });

  it("shows Reconnect in the state slot for a leg not ready yet, and still offers its red Disconnect", () => {
    expect(legRowHtml(aider)).toContain(
      '<span class="legState"><span class="tag bad">Reconnect</span></span>' +
        '<button type="button" class="legAct disconnect" data-leg-disconnect="aider">Disconnect</button>',
    );
  });

  it("leaves the state slot empty for a disconnected leg, so its green Connect sits in the same column", () => {
    expect(legRowHtml(grok)).toContain(
      '<span class="legState"></span><button type="button" class="legAct connect" data-leg-connect="grok">Connect</button>',
    );
  });

  it("puts a local model's Installed tag, or an empty slot, right beside its action", () => {
    expect(localRowHtml(installed)).toContain(
      '<span class="legState"><span class="tag legOk">Installed ✓</span></span><button type="button" class="legAct remove"',
    );
    expect(localRowHtml(fits)).toContain(
      '<span class="legState"></span><button type="button" class="legAct install"',
    );
    expect(localRowHtml(tooBig)).toContain(
      '<span class="legState"></span><span class="legAct off">Too big</span>',
    );
  });
});

describe("the wiring and styles", () => {
  it("the Legs sheet builds its list with this module", () => {
    const src = readFileSync(join(www, "tools-ui.js"), "utf8");
    expect(src).toContain('from "./legs-list-model.js"');
  });

  it("the stylesheet gives every action one width, red for remove and green for add", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    const themesCss = readFileSync(join(www, "css", "themes.css"), "utf8");
    // The colours are status tokens in themes.css now: check the rule uses the red or green token, and what that token holds.
    expect(css).toMatch(/\.legAct\s*\{[^}]*width:\s*\d+px/);
    expect(css).toMatch(/\.legAct\.disconnect\s*\{[^}]*color:\s*var\(--state-bad-soft\)/);
    expect(themesCss).toMatch(/--state-bad-soft:\s*#fecaca/);
    expect(css).toMatch(/\.legAct\.remove\s*\{/);
    expect(css).toMatch(/\.legAct\.connect\s*\{[^}]*color:\s*var\(--state-ok-soft\)/);
    expect(themesCss).toMatch(/--state-ok-soft:\s*#bbf7d0/);
    expect(css).toMatch(/\.legAct\.install\s*\{/);
  });

  it("draws the bar on the row itself, the same blue panel the active leg always had", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    const row = css.match(/\.legRow\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(row).toMatch(/display:\s*flex/);
    expect(row).toMatch(/border:\s*1px solid var\(--accent2/);
    expect(row).toMatch(/background:\s*var\(--ctl/);
    expect(row).toMatch(/min-height:\s*\d+px/);
  });

  it("gives the pick button no border or fill, so only the row draws the bar", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    const pick = css.match(/\.legPick\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(pick).toMatch(/border:\s*0/);
    expect(pick).toMatch(/background:\s*none/);
  });

  it("gives the state slot a fixed width and sets it against the action", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    const slot = css.match(/\.legState\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(slot).toMatch(/min-width:\s*\d+px/);
    expect(slot).toMatch(/justify-content:\s*flex-end/);
  });

  it("keeps the green and red status dots inside the bar, since they no longer sit under the old option button", () => {
    const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");
    expect(css).toMatch(/\.legRow \.dot\.ok\s*\{/);
    expect(css).toMatch(/\.legRow \.dot\.bad\s*\{/);
  });
});

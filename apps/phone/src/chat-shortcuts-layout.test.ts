import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { IMPORT_INTRO, importSheetHtml } from "../www/import-sheet.js";
import { budgetSectionHtml } from "../www/costs-sheet.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const html = readFileSync(join(www, "index.html"), "utf8");
const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");
const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");

const scan = {
  clis: [{ id: "claude", label: "Claude Code", ready: true, detail: "Ready" }],
  rules: [{ path: "AGENTS.md", lines: 120 }],
  mcpServers: ["depsonar"],
};

describe("Settings no longer carries what has a home elsewhere", () => {
  it("drops Bots, New chat and Diff review rows and guide lines", () => {
    for (const gone of ["Bots", "New chat", "Diff review"]) {
      expect(settings).not.toContain(`["${gone}"`);
      expect(settings).not.toMatch(new RegExp(`row\\("\\w+", "${gone}"`));
    }
    expect(settings).not.toMatch(/onBots|onDiff|onNew/);
  });

  it("keeps Costs and Import, each with a plain guide line and a current value", () => {
    expect(settings).toContain('["Costs", "spend leaderboard, monthly cap, savings, quiet hours"');
    expect(settings).toContain('["Import", "pull CLIs, rules, MCP into Iris"');
    expect(settings).toMatch(/row\("costs", "Costs", costsValue/);
    expect(settings).toMatch(/row\("import", "Import", importValue/);
  });
});

describe("New chat is a + on the message box", () => {
  const actions = html.slice(html.indexOf('<div class="composer-actions">'));

  it("draws #composerNewChat first in the composer action row", () => {
    expect(html.match(/id="composerNewChat"/g)?.length).toBe(1);
    expect(actions.indexOf('id="composerNewChat"')).toBeGreaterThan(-1);
    expect(actions.indexOf('id="composerNewChat"')).toBeLessThan(actions.indexOf('id="img"'));
    expect(actions).toMatch(/aria-label="New chat"/);
  });

  it("starts a new chat when tapped", () => {
    expect(boot).toMatch(
      /getElementById\("composerNewChat"\)\?\.addEventListener\("click", startNewChat\)/,
    );
  });
});

describe("Diff review sits on the Files tab", () => {
  it("adds a Diff review button to the Files strip beside Live and Preview", () => {
    const strip = html.slice(html.indexOf('id="paneTabStrip"'), html.indexOf('id="paneLiveView"'));
    expect(strip).toContain('id="paneLiveBtn"');
    expect(strip).toContain('id="panePreviewBtn"');
    expect(strip).toContain('id="paneDiffReviewBtn"');
  });

  it("opens the diff review from that button", () => {
    const at = boot.indexOf('getElementById("paneDiffReviewBtn")');
    expect(at).toBeGreaterThan(-1);
    expect(boot.slice(at, at + 300)).toContain("openDiffReview()");
  });
});

describe("Chat tab shortcut strip", () => {
  const chat = html.slice(html.indexOf('id="chatView"'), html.indexOf('id="list"'));

  it("puts Repo, History, Routing and Approvals at the top of the Chat tab", () => {
    const ids = ["chatRepoBtn", "chatHistoryBtn", "chatRoutingBtn", "chatApprovalsBtn"];
    const at = ids.map((id) => chat.indexOf(`id="${id}"`));
    for (const n of at) expect(n).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(chat.indexOf('id="chatTabStrip"')).toBeLessThan(chat.indexOf('id="repoAlert"'));
  });

  it("wires each button to the sheet it names", () => {
    expect(boot).toMatch(/"chatRepoBtn"\)\?\.addEventListener\("click", openRepoPicker\)/);
    expect(boot).toMatch(/"chatHistoryBtn"\)\?\.addEventListener\("click", openHistory\)/);
    expect(boot).toMatch(/"chatRoutingBtn"\)\?\.addEventListener\("click", openPresetPicker\)/);
    expect(boot).toMatch(/"chatApprovalsBtn"\)\?\.addEventListener\("click", openApprovalSheet\)/);
  });

  it("styles the strip like the Files strip and keeps it from growing", () => {
    expect(cssB).toMatch(/#chatTabStrip \{ flex: none; display: flex;[^}]*overflow-x: auto/);
  });
});

describe("Import sheet explains itself and always has working buttons", () => {
  it("says what Import does in every state", () => {
    for (const opts of [{}, { loading: true }, { offline: true }, { syncing: true }]) {
      const out = importSheetHtml(opts.loading ? null : scan, opts);
      expect(out).toContain("Import reads what this PC already has set up");
      expect(out).toContain("data-import-sync");
      expect(out).toContain("data-import-refresh");
    }
    expect(IMPORT_INTRO).toMatch(/No API keys or tokens are copied/);
  });

  it("enables Sync and Rescan once a scan is in", () => {
    const out = importSheetHtml(scan);
    expect(out).toMatch(/data-import-sync>Sync into Iris</);
    expect(out).toMatch(/data-import-refresh>Rescan</);
  });

  it("disables Sync while scanning, offline, or syncing", () => {
    expect(importSheetHtml(null, { loading: true })).toMatch(/data-import-sync disabled/);
    expect(importSheetHtml(null, { loading: true })).toContain("Scanning…");
    expect(importSheetHtml(scan, { offline: true })).toMatch(/data-import-sync disabled/);
    expect(importSheetHtml(scan, { offline: true })).toContain("Not connected to the computer yet");
    expect(importSheetHtml(scan, { syncing: true })).toContain("Syncing…");
  });

  it("explains each scanned section", () => {
    const out = importSheetHtml(scan);
    expect(out).toContain("Ready means signed in on this PC");
    expect(out).toContain("Rule files in the locked repo");
    expect(out).toContain("Tool servers the repo's agents can call");
  });

  it("only repaints the Import sheet when a scan answer arrives", () => {
    expect(boot).toContain("if (importSheetShown()) paintImportSheet(msg);");
  });
});

describe("Costs sheet's Budget section is split into labelled sections", () => {
  const out = budgetSectionHtml({ spentUsd: 5, pctUsed: 20, savedUsd30d: 14.5, turns30d: 18 });

  it("names each section and says what Budget does", () => {
    for (const head of ["This month", "Monthly spend cap", "Savings", "Quiet hours", "Setup"]) {
      expect(out).toContain(`<div class="uxSectionHead">${head}</div>`);
    }
    expect(out).toContain("Budget keeps paid model spend in check");
  });

  it("explains the cap buttons and the replay", () => {
    expect(out).toContain("Tap a cap.");
    expect(out).toContain("Replay reads this PC's local agent transcripts");
    expect(out).toContain("data-import-open>Open Import<");
  });
});

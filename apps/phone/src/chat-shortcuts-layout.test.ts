// @vitest-environment happy-dom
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

  it("keeps Budget, Leaderboard and Import, each with a plain guide line and a current value", () => {
    expect(settings).toContain('["Budget", "monthly cap, cloud cap, quiet hours"');
    expect(settings).toContain('["Leaderboard", "spend and usage by repo, chat and bot"');
    expect(settings).toContain('["Import", "pull CLIs, rules, MCP into Iris"');
    expect(settings).toMatch(/row\("budget", "Budget", costsValue/);
    expect(settings).toMatch(/row\("leaderboard", "Leaderboard"\)/);
    expect(settings).toMatch(/row\("import", "Import", importValue/);
  });
});

describe("Reload session is in the upper-left ⋯ menu, not on the message box", () => {
  const actions = html.slice(html.indexOf('<div class="composer-actions">'));
  const shell = readFileSync(join(www, "shell.js"), "utf8");

  it("is not on the message box any more", () => {
    expect(html).not.toMatch(/id="composerReloadSession"/);
    expect(actions).not.toMatch(/Reload session/);
    expect(actions).not.toMatch(/New chat/);
  });

  it("offers Reload session as a row in the connection menu, beside Restart Host and Reload UI", () => {
    const row = shell.indexOf('act: "reload-session"');
    expect(row).toBeGreaterThan(-1);
    expect(shell.slice(Math.max(0, row - 100), row + 40)).toMatch(/label: "Reload session"/);
    expect(row).toBeLessThan(shell.indexOf('act: "restart-host"'));
    expect(shell.indexOf('act: "reload"')).toBeGreaterThan(shell.indexOf('act: "reload-session"'));
  });

  it("the menu row dispatches the reload event, and boot.js re-reads the full history on it", () => {
    expect(shell).toMatch(
      /dataset\.act === "reload-session"[\s\S]*?new CustomEvent\("iris:reload-session"\)/,
    );
    expect(boot).toMatch(/document\.addEventListener\("iris:reload-session", reloadSession\)/);
    const at = boot.indexOf("function reloadSession()");
    expect(at).toBeGreaterThan(-1);
    expect(boot.slice(at, at + 400)).toContain('type: "chat", id: "unified"');
    expect(boot.slice(at, at + 400)).not.toContain("new_chat");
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
  const menu = html.slice(html.indexOf('id="chatSettingsMenu"'), html.indexOf('id="msg"'));

  it("puts Repo, History, Routing and Approvals in the Coding Setup menu", () => {
    const ids = ["chatRepoBtn", "chatHistoryBtn", "chatRoutingBtn", "chatApprovalsBtn"];
    const at = ids.map((id) => menu.indexOf(`id="${id}"`));
    for (const n of at) expect(n).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(menu.indexOf('id="chatTabStrip"')).toBeGreaterThan(-1);
  });

  it("wires each button to the sheet it names", () => {
    expect(boot).toMatch(
      /"chatRepoBtn"\)\?\.addEventListener\("click", \(\) => \{\s*closeChatSettingsMenu\(\);\s*openRepoPicker\(\);/,
    );
    expect(boot).toMatch(
      /"chatHistoryBtn"\)\?\.addEventListener\("click", \(\) => \{\s*closeChatSettingsMenu\(\);\s*openHistory\(\);/,
    );
    expect(boot).toMatch(
      /"chatRoutingBtn"\)\?\.addEventListener\("click", \(\) => \{\s*closeChatSettingsMenu\(\);\s*openPresetPicker\(\);/,
    );
    expect(boot).toMatch(
      /"chatApprovalsBtn"\)\?\.addEventListener\("click", \(\) => \{\s*closeChatSettingsMenu\(\);\s*openApprovalSheet\(\);/,
    );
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

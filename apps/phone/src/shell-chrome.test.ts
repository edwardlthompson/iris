import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

function read(name: string): string {
  return readFileSync(join(www, name), "utf8");
}

describe("@iris/phone shell chrome (remote absorb)", () => {
  it("ships Chat / Dual pane / Files and forbids Screen", () => {
    const html = read("index.html");
    expect(html).toMatch(
      /id="tabChat"[^>]*aria-label="Code"[^>]*>.*<span class="tabText">Code<\/span>/,
    );
    expect(html).toMatch(/id="tabFiles"[^>]*aria-label="Files"[^>]*>.*📁.*Files/);
    expect(html).toMatch(/id="tabBots"[^>]*aria-label="Bots"[^>]*>.*🤖.*Bots/);
    expect(html).toMatch(/id="tabImages"[^>]*aria-label="Media"[^>]*>.*🖼️.*Media/);
    expect(html).toMatch(/id="tabAudio"[^>]*aria-label="Audio"[^>]*>.*🎵.*Audio/);
    expect(html).toMatch(/id="tabFeed"[^>]*aria-label="Feed"[^>]*>.*🔔.*Feed/);
    const css = read("css/remote-a.css");
    expect(css).toMatch(/@media \(orientation: portrait\) and \(max-width: 640px\)/);
    expect(css).toMatch(/\.seg \.tabEmoji \{ display: none; \}/);
    expect(html).toMatch(/id="tabPane"/);
    expect(html).toMatch(/id="tabFiles"/);
    expect(html).not.toMatch(/tabScreen|screenView|id="liveBanner"/);
    expect(html).toMatch(/id="gate"/);
    expect(html).toMatch(/id="pair-form"/);
    expect(html).toMatch(/id="actionBar"/);
    expect(html).toMatch(/id="qnBar"/);
    expect(html).toMatch(/id="queueBar"/);
    expect(html).toMatch(/css\/remote-a\.css/);
    expect(html).toMatch(/composer-actions/);
    // Legs, History, New, Routing, Model and Repo moved behind the gear in the header.
    expect(html).not.toMatch(
      /id="pickHistory"|id="newChat"|id="pickPreset"|id="pickModel"|id="pickLegs"|id="repoChip"/,
    );
    expect(html).toMatch(/id="settingsBtn"/);
    expect(html.indexOf('id="connDot"')).toBeLessThan(html.indexOf('id="settingsBtn"'));
    // The three-dot button is gone: the connection dot opens the same menu.
    expect(html).not.toMatch(/id="menuBtn"/);
    expect(html).toMatch(/<button[^>]*id="connDot"/);
    expect(html).not.toMatch(/statusBell/);
    // Send-mode icon sits in the composer, after the photo button.
    expect(html).toMatch(/id="img"/);
    expect(html).toMatch(/id="sendMode"/);
    expect(html).toMatch(/id="send"/);
    expect(html.indexOf('id="img"')).toBeLessThan(html.indexOf('id="sendMode"'));
    expect(html.indexOf('id="sendMode"')).toBeLessThan(html.indexOf('id="send"'));
    // The message-area Copy and Paste buttons were removed; long-press copies a whole message instead.
    expect(html).not.toMatch(/Paste clipboard|Copy from host/);
  });

  it("ports cursor-remote-lite VS Code dark tokens", () => {
    const html = read("index.html");
    const a = read("css/remote-a.css");
    expect(html).toMatch(/theme-color" content="#1e1e1e"/);
    expect(a).toMatch(/#1e1e1e/);
    expect(a).toMatch(/#0e639c/);
    expect(a).toMatch(/\.human \.bubble/);
  });

  it("shell modules have no Screen / CDP frame paths", () => {
    const js = read("shell.js");
    expect(js).toMatch(/export function setMode/);
    expect(js).not.toMatch(/screenView|tabScreen|onFrame/);
  });

  it("Performance sheet leads with Auto; model chip tracks auto pick", () => {
    const tools = read("tools-ui.js");
    const html = read("index.html");
    const boot = read("boot.js");
    expect(tools.indexOf('id: "auto"')).toBeLessThan(tools.indexOf('id: "manual"'));
    expect(tools.indexOf('id: "manual"')).toBeLessThan(tools.indexOf('id: "savings"'));
    expect(tools).toMatch(/grok-4\.7:xhigh/);
    expect(tools).toMatch(/renderUsageBar/);
    expect(tools).toMatch(/Switch to Manual/);
    expect(html).not.toMatch(/id="pickModel"/);
    expect(boot).toMatch(/onModel/);
    expect(boot).toMatch(/Auto-pairing/);
    expect(boot).toMatch(/modelShortLabel\((pickedModel)\)/);
    expect(boot).toMatch(/renderUsageBar/);
  });

  it("wires approval, questionnaire, and queue bars", () => {
    const bars = read("bars-ui.js");
    const boot = read("boot.js");
    expect(bars).toMatch(/export function renderActionBar/);
    expect(bars).toMatch(/export function renderQuestions/);
    expect(bars).toMatch(/export function renderQueue/);
    expect(boot).toMatch(/renderActionBar/);
    expect(boot).toMatch(/renderQuestions/);
    expect(boot).toMatch(/type: "approval"/);
    expect(boot).toMatch(/type: "question"/);
  });

  it("renders changed files and diffs and forbids Screen", () => {
    const files = read("files-ui.js");
    const boot = read("boot.js");
    const html = read("index.html");
    expect(files).toMatch(/export function renderChangedFiles/);
    expect(files).toMatch(/export function showDiff/);
    expect(boot).toMatch(/type: "changes"/);
    expect(boot).toMatch(/type === "diff"/);
    expect(html).not.toMatch(/id="tabScreen"/);
  });

  it("shows a composer cost estimate chip", () => {
    const cost = read("cost-ui.js");
    const boot = read("boot.js");
    const html = read("index.html");
    // The estimate row above the message box was removed on request.
    expect(html).not.toMatch(/id="costChip"|id="chatTools"/);
    expect(cost).toMatch(/~\$/);
    expect(boot).not.toMatch(/renderCostChip/);
  });

  it("overflow sheet covers connection status, reload, and unpair; gear sheet covers legs", () => {
    const shell = read("shell.js");
    const boot = read("boot.js");
    const gear = read("settings-sheet.js");
    expect(shell).toMatch(/Reload UI/);
    expect(shell).toMatch(/Disconnect/);
    // OD-5: the status sheet is health and recovery only. Legs are listed in the gear sheet (checked below).
    expect(shell).not.toMatch(/Legs: \$\{legs\}/);
    expect(shell).toMatch(/Connected/);
    expect(shell).toMatch(/UI \$\{UI_BUILD\}/);
    expect(gear).toMatch(/row\("legs"/);
    // Repo, History, Routing and Approvals now sit on the Chat tab's shortcut strip, not in Settings.
    expect(gear).not.toMatch(/row\("repo"/);
    expect(boot).toMatch(/getOverflow/);
    expect(boot).toMatch(/showSettingsSheet/);
  });

  it("header status is a green or red dot, not a bell", () => {
    const shell = read("shell.js");
    const a = read("css/remote-a.css");
    expect(shell).toMatch(/connDot/);
    expect(shell).toMatch(/classList\.toggle\("ok", ok\)/);
    expect(shell).toMatch(/\$\("connDot"\)\?\.addEventListener\("click"/);
    expect(a).toMatch(/\.connDot\.ok/);
    expect(a).not.toMatch(/#statusBell/);
  });

  it("registers a service worker and opens approvals from a push deep link", () => {
    const sw = read("sw.js");
    const boot = read("boot.js");
    const manifest = read("manifest.webmanifest");
    expect(manifest).toMatch(/#1e1e1e/);
    expect(sw).toMatch(/caches\.open/);
    expect(sw).toMatch(/notificationclick/);
    expect(sw).toMatch(/approval/);
    expect(boot).toMatch(/serviceWorker\.register/);
    expect(boot).toMatch(/approval/);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  extractOpenUIBlocks,
  hydrateOpenUIIslands,
  parseOpenUITree,
  renderOpenUITreeHtml,
} from "../www/openui-island.js";
import {
  deriveExportTitle,
  detectExportFormats,
  messageHtml,
  renderRichBody,
} from "../www/bots-thread-html.js";
import { renderBotForm } from "../www/bots-tab-form.js";

const wwwDir = resolve(import.meta.dirname, "../www");

describe("S87–S89 end-to-end phone wiring", () => {
  it("extracts fenced openui blocks while preserving companion Markdown", () => {
    const md =
      "Here is the monthly summary.\n\n" +
      '```openui\nroot = Card("Summary", [chart])\nchart = BarChart("Spend", ["Jan", "Feb"], [12, 24])\n```\n\n' +
      "Keep watching February.";
    const html = renderRichBody(md, false);
    expect(html).toContain("Here is the monthly summary.");
    expect(html).toContain("Keep watching February.");
    expect(html).toContain('class="openuiSlot"');
    expect(html).toContain("data-openui-src=");
    // User messages must stay strictly escaped and never mount OpenUI slots.
    const userHtml = renderRichBody(md, true);
    expect(userHtml).not.toContain('class="openuiSlot"');
  });

  it("renders all 8 Iris OpenUI components safely including SVG BarChart bars", () => {
    const src = [
      'root = Card("Team Status", [h, tbl, ch, tasks, btn, frm, code])',
      'h = Text("On track", "heading")',
      'tbl = Table(["Bot", "Status"], [["News", "Active"]])',
      'ch = BarChart("Runs", ["Mon", "Tue"], [5, 10])',
      'tasks = TaskList([{label: "Verify feed", done: true}, {label: "Ship APK", done: false}])',
      'btn = Button("Run Now", "run_routine", "rt_1")',
      'frm = Form("Raise Cap", "Save", "raise_cap", [{name: "monthlyCapUsd", label: "USD", type: "number"}])',
      'code = CodeBlock("const x = 1;", "js")',
    ].join("\n");
    const parsed = parseOpenUITree(src, { complete: true });
    expect(parsed.ok).toBe(true);
    const out = renderOpenUITreeHtml(parsed);
    expect(out).toContain('class="openuiCard"');
    expect(out).toContain("Team Status");
    expect(out).toContain("openuiTone-heading");
    expect(out).toContain('class="openuiTable"');
    expect(out).toContain("<svg");
    expect(out).toContain("<rect");
    expect(out).toContain("Verify feed");
    expect(out).toContain('data-openui-verb="run_routine"');
    expect(out).toContain('data-openui-target="rt_1"');
    expect(out).toContain('data-openui-verb="raise_cap"');
    expect(out).toContain('data-lang="js"');
  });

  it("hydrates openui slots and routes Button clicks via onAction without calling window.__OpenUI", () => {
    const handlers = new Map();
    const fakeBtn = {
      getAttribute: (k: string) => (k === "data-openui-verb" ? "open_thread" : "bot_42"),
      addEventListener: (ev: string, fn: () => void) => handlers.set(ev, fn),
    };
    const fakeSlot = {
      dataset: {} as Record<string, string>,
      innerHTML: "",
      getAttribute: (k: string) =>
        k === "data-openui-src"
          ? 'root = Card("Hi", [b])\nb = Button("Open", "open_thread", "bot_42")'
          : "",
      querySelectorAll: (sel: string) => (sel === "button[data-openui-verb]" ? [fakeBtn] : []),
    };
    const fakeRoot = {
      querySelectorAll: (sel: string) => (sel === ".openuiSlot[data-openui-src]" ? [fakeSlot] : []),
    };
    const onAction = vi.fn();
    hydrateOpenUIIslands(fakeRoot, { onAction });
    expect(fakeSlot.innerHTML).toContain('data-openui-tree="1"');
    handlers.get("click")?.();
    expect(onAction).toHaveBeenCalledWith("open_thread", { targetId: "bot_42" });
  });

  it("renders Project Manager toggle and OpenUI opt-out toggle (checked by default) in bot settings form", () => {
    const htmlDefault = renderBotForm(
      {
        isNew: true,
        bot: { id: "b0", name: "New Bot" },
        sched: null,
      },
      [],
      [],
      [],
      [],
    );
    expect(htmlDefault).toMatch(/id="btOpenUI"[^>]*checked/);

    const htmlOptOut = renderBotForm(
      {
        isNew: false,
        bot: { id: "b2", name: "Plain Bot", openui: false },
        sched: null,
      },
      [],
      [],
      [],
      [],
    );
    expect(htmlOptOut).not.toMatch(/id="btOpenUI"[^>]*checked/);

    const html = renderBotForm(
      {
        isNew: false,
        bot: { id: "b1", name: "Ops PM", isOrchestrator: true, openui: true },
        sched: null,
      },
      [],
      [],
      [],
      [],
    );
    expect(html).toContain('id="btOrchestrator"');
    expect(html).toContain('id="btOpenUI"');
    expect(html).toMatch(/id="btOrchestrator"[^>]*checked/);
    expect(html).toMatch(/id="btOpenUI"[^>]*checked/);
  });

  it("wires Feed, Ledger, OpenUI, and opt-in PM toggle across index.html, boot.js, and CSS", () => {
    const indexHtml = readFileSync(resolve(wwwDir, "index.html"), "utf8");
    const bootJs = readFileSync(resolve(wwwDir, "boot.js"), "utf8");
    const css = readFileSync(resolve(wwwDir, "css/bots-tab.css"), "utf8");
    const botsTabJs = readFileSync(resolve(wwwDir, "bots-tab.js"), "utf8");

    expect(indexHtml).toContain("./vendor/openui/openui-styles.css");
    expect(indexHtml).toContain("./vendor/openui/openui-bundle.min.js");
    expect(indexHtml).toContain('id="chatPmModeBtn"');
    expect(bootJs).toContain('msg.type === "feed_page_result"');
    expect(bootJs).toContain('msg.type === "ledger_result"');
    expect(bootJs).toContain("onLedgerAction:");
    expect(bootJs).toContain("onOpenUIAction:");
    expect(bootJs).toContain("pmMode: pmModeSetting");
    expect(bootJs).toContain("onQuickExport:");
    expect(bootJs).toContain("saveBotDocument(");
    expect(bootJs).toContain('"approval_reply" ? { type: "approval"');
    expect(botsTabJs).toContain("hydrateOpenUIIslands(");
    expect(botsTabJs).toContain("[data-ledger-act]");
    expect(botsTabJs).toContain("setLedger(");
    expect(botsTabJs).toContain('act === "quickExport"');
    expect(indexHtml).toContain("PM: Auto");
    expect(css).toContain("body.feed-only");
    expect(css).toContain(".openuiChartSvg");
    expect(css).toContain(".botMediaExport");
  });

  it("extractOpenUIBlocks leaves plain text untouched", () => {
    const plain = "No interactive blocks here.";
    expect(extractOpenUIBlocks(plain, () => "REPLACED")).toBe(plain);
  });

  it("renders tailored inline export buttons beneath charts, tables, and OpenUI blocks", () => {
    expect(detectExportFormats("<svg><rect/></svg>")).toEqual([
      "png",
      "svg",
      "pdf",
      "pptx",
      "xlsx",
    ]);
    expect(detectExportFormats("| A | B |\n|---|---|\n| 1 | 2 |")).toEqual([
      "xlsx",
      "csv",
      "pdf",
      "pptx",
    ]);
    expect(detectExportFormats('```openui\nroot = Card("Hi", [])\n```')).toEqual(["pdf", "pptx"]);
    expect(detectExportFormats("Plain text answer")).toEqual([]);

    const msg = messageHtml(
      {
        role: "bot",
        text: "Chart:\n<svg><text>Mfg</text><text>44.2%</text></svg>",
        ts: Date.now(),
      },
      0,
      { id: "b1", name: "Puerto Rico Bot" },
    );
    expect(msg).toContain("data-media-export");
    expect(msg).toContain('data-fmt="png"');
    expect(msg).toContain('data-fmt="svg"');
    expect(msg).toContain('data-fmt="pdf"');
    expect(msg).toContain('data-fmt="pptx"');
    expect(msg).toContain('data-fmt="xlsx"');
    expect(
      deriveExportTitle(
        { text: "Overview" },
        { name: "Puerto Rico Bot" },
        '<svg><text x="360" y="30">Puerto Rico GDP by Industry (FY 2024)</text></svg>',
      ),
    ).toBe("Puerto Rico GDP by Industry (FY 2024)");
    expect(
      deriveExportTitle(
        { text: '```openui\nroot = Card("Quarterly Revenue", [])\n```' },
        { name: "Analyst" },
      ),
    ).toBe("Quarterly Revenue");
  });
});

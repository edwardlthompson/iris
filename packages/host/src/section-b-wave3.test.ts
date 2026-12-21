import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { generateTwoHostPodcast } from "./audio-gen.js";
import { buildIrisBotBundle, parseIrisBotBundle } from "./bot-bundle.js";
import { deleteBotWorkspaceFile } from "./bot-files.js";
import { globalSearchBots } from "./bot-global-search.js";
import { addTypedMemory, writeIdentityDoc } from "./bot-identity.js";
import { ingestBotKb, ingestBotKbFile, queryBotKb } from "./bot-kb.js";
import { botFilesDir } from "./bot-memory.js";
import { dispatchChannelAlertDetailed } from "./channel-bridge.js";
import { readCodeArtifact, runCodeInterpreter } from "./code-interpreter.js";
import { callHaService, listHaEntities } from "./connectors/home-assistant.js";
import { appendDocxParagraphsInPlace, editXlsxInPlace } from "./documents/edit-inplace.js";
import {
  isSenderAllowed,
  issueDmPairingCode,
  parseInboundChannelPayload,
  verifyDmPairingCode,
} from "./inbound-channels.js";
import { runBrowserAction } from "./pool-browser.js";
import { webSearchDocs } from "./pool-web.js";
import { finishTaskRecording, recordTaskStep, startTaskRecording } from "./teach-task.js";

describe("Section B Wave 3", () => {
  let tmpHome = "";
  const prevHome = process.env.IRIS_HOME;
  const prevSecret = process.env.IRIS_TEST_SECRET;
  const prevSearx = process.env.SEARXNG_URL;

  beforeEach(() => {
    tmpHome = mkdtempSync(join(tmpdir(), "iris-b3-"));
    process.env.IRIS_HOME = tmpHome;
    process.env.IRIS_TEST_SECRET = "TOP_SECRET_VALUE_999";
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    if (prevSecret === undefined) delete process.env.IRIS_TEST_SECRET;
    else process.env.IRIS_TEST_SECRET = prevSecret;
    if (prevSearx === undefined) delete process.env.SEARXNG_URL;
    else process.env.SEARXNG_URL = prevSearx;
    rmSync(tmpHome, { recursive: true, force: true });
  });

  it("B-002: bot-kb uses hybrid BM25+vector scoring and ingests HTML files", async () => {
    ingestBotKb("b1", {
      title: "Launch Spec",
      text: "The zymurgist protocol requires checksum verification on every payload.",
    });
    ingestBotKb("b1", {
      title: "Unrelated Note",
      text: "Grocery list: apples, pears, sparkling water, coffee beans.",
    });
    const hits = queryBotKb("b1", "zymurgist checksum", 2);
    expect(hits[0]?.title).toBe("Launch Spec");
    const htmlFile = join(tmpHome, "note.html");
    writeFileSync(
      htmlFile,
      "<html><body><h1>Alpha</h1><script>evil()</script><p>Quarterly revenue rose 14%.</p></body></html>",
    );
    const res = await ingestBotKbFile("b1", htmlFile);
    expect(res.ok).toBe(true);
    const htmlHits = queryBotKb("b1", "quarterly revenue", 2);
    expect(htmlHits[0]?.text).toContain("14%");
    expect(htmlHits[0]?.text).not.toContain("evil()");
  });

  it("B-008: channel-bridge reports HTTP failures and inbound parser/pairing enforce allowlists", async () => {
    const fakeFetch = (async () =>
      new Response("nope", { status: 502 })) as unknown as typeof fetch;
    const out = await dispatchChannelAlertDetailed(
      "Alert",
      "Body",
      { genericWebhook: "https://example.com/hook" },
      fakeFetch,
    );
    expect(out.attempted).toBe(1);
    expect(out.sent).toBe(0);
    expect(out.failed).toBe(1);
    expect(out.details[0]?.status).toBe(502);

    const parsed = parseInboundChannelPayload("telegram", {
      message: {
        from: { id: 42, username: "alice" },
        chat: { id: 99 },
        text: "/brief morning",
      },
    });
    expect(parsed?.isCommand).toBe(true);
    expect(parsed?.command).toBe("brief");
    expect(isSenderAllowed("42", ["42"])).toBe(true);
    expect(isSenderAllowed("42", [])).toBe(false);
    const code = issueDmPairingCode("42");
    expect(verifyDmPairingCode("42", "000000")).toBe(false);
    expect(verifyDmPairingCode("42", code)).toBe(true);
    expect(verifyDmPairingCode("42", code)).toBe(false);
  });

  it("B-013: Home Assistant client lists entities and blocks unapproved service calls", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify([{ entity_id: "light.office", state: "on" }]), {
        status: 200,
      })) as unknown as typeof fetch;
    const list = await listHaEntities(
      { url: "http://ha.local:8123", token: "tok" },
      "light",
      fakeFetch,
    );
    expect(list.ok).toBe(true);
    expect(list.entities).toHaveLength(1);
    const blocked = await callHaService(
      { url: "http://ha.local:8123", token: "tok" },
      { domain: "light", service: "turn_off", entityId: "light.office", approved: false },
      fakeFetch,
    );
    expect(blocked.ok).toBe(false);
    const ok = await callHaService(
      { url: "http://ha.local:8123", token: "tok" },
      { domain: "light", service: "turn_off", entityId: "light.office", approved: true },
      fakeFetch,
    );
    expect(ok.ok).toBe(true);
  });

  it("B-015: webSearchDocs routes through configured SearXNG endpoint first", async () => {
    process.env.SEARXNG_URL = "http://searx.local:8080";
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          results: [{ title: "SearX Hit", url: "https://example.org", content: "snippet ok" }],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;
    const text = await webSearchDocs("iris test", fakeFetch);
    expect(text).toContain("SearX Hit");
  });

  it("B-016: edits existing XLSX and DOCX files in place preserving prior content", async () => {
    const xlsxPath = join(tmpHome, "book.xlsx");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Data");
    ws.getCell("A1").value = "Original";
    await wb.xlsx.writeFile(xlsxPath);
    const editRes = await editXlsxInPlace(xlsxPath, {
      sheetName: "Data",
      setCells: { B1: 42 },
      appendRows: [["Row2", 99]],
    });
    expect(editRes.updatedCells).toBe(1);
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.readFile(xlsxPath);
    expect(wb2.getWorksheet("Data")?.getCell("A1").value).toBe("Original");
    expect(wb2.getWorksheet("Data")?.getCell("B1").value).toBe(42);

    const docxPath = join(tmpHome, "doc.docx");
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p><w:sectPr/></w:body></w:document>',
    );
    writeFileSync(docxPath, await zip.generateAsync({ type: "nodebuffer" }));
    await appendDocxParagraphsInPlace(docxPath, ["Added line"]);
    const z2 = await JSZip.loadAsync(readFileSync(docxPath));
    const xml = await z2.file("word/document.xml")!.async("string");
    expect(xml).toContain("Hello");
    expect(xml).toContain("Added line");
  });

  it("B-017: code interpreter isolates host secrets and captures artifacts", async () => {
    const res = await runCodeInterpreter({
      sessionId: "s1",
      language: "node",
      code: 'import fs from "node:fs"; import path from "node:path"; console.log("secret=" + (process.env.IRIS_TEST_SECRET || "NONE")); fs.writeFileSync(path.join(process.env.IRIS_PLOT_DIR, "out.json"), JSON.stringify({ok:true}));',
    });
    expect(res.ok).toBe(true);
    expect(res.stdout).toContain("secret=NONE");
    expect(res.artifacts.map((a) => a.name)).toContain("out.json");
    expect(readCodeArtifact("s1", "out.json")?.toString("utf8")).toContain('"ok":true');
  });

  it("X-021: browser navigate blocks loopback SSRF addresses", async () => {
    const res = await runBrowserAction({ action: "navigate", url: "http://127.0.0.1:8787/" });
    expect(res).toMatch(/rejected|unavailable/i);
  });

  it("B-020: teach-task masks sensitive fills as secure_fill in drafted SKILL.md", () => {
    startTaskRecording("rec1", "Portal Login");
    recordTaskStep("rec1", { action: "navigate", url: "https://example.com/login" });
    recordTaskStep("rec1", { action: "fill", selector: "#password", text: "hunter2" });
    const out = finishTaskRecording("rec1");
    expect(out?.slug).toBe("portal-login");
    expect(out?.skillMd).toContain("secure_fill");
    expect(out?.skillMd).not.toContain("hunter2");
  });

  it("B-027: generateTwoHostPodcast returns a two-host script and WAV audio", async () => {
    const out = await generateTwoHostPodcast({
      title: "Morning Brief",
      summary: "Sales increased 12%.\nSupport queue is clear.",
    });
    expect(out.ok).toBe(true);
    expect(out.script).toContain("Alex:");
    expect(out.script).toContain("Sam:");
    expect(out.base64.length).toBeGreaterThan(100);
  });

  it("B-037: globalSearchBots finds matches across identity, KB, and typed memory", () => {
    writeIdentityDoc("SOUL.md", "Focus on astrophysics accuracy.");
    ingestBotKb("b1", { title: "Notes", text: "Exoplanet astrophysics transit curve." });
    addTypedMemory("b1", {
      tier: "semantic",
      text: "Interested in astrophysics papers",
      source: "chat",
      confidence: 0.9,
    });
    const hits = globalSearchBots([{ id: "b1", name: "Astro" }], "astrophysics");
    const kinds = new Set(hits.map((h) => h.kind));
    expect(kinds.has("identity")).toBe(true);
    expect(kinds.has("kb")).toBe(true);
    expect(kinds.has("typed_memory")).toBe(true);
  });

  it("B-044: bot bundle export redacts secrets and round-trips", () => {
    const bundle = buildIrisBotBundle({
      bot: {
        id: "b1",
        name: "Helper",
        systemPrompt: `Use ${"sk-"}1234567890abcdef1234567890 carefully`,
        mode: "chat",
        webSearch: true,
        createdAt: 1,
      },
      skills: [{ slug: "demo", content: "Bearer abcdefghijklmnopqrstuvwxyz" }],
    });
    expect(bundle.bot.systemPrompt).not.toContain("sk-1234567890");
    expect(bundle.skills[0]?.content).not.toContain("abcdefghijklmnopqrstuvwxyz");
    const parsed = parseIrisBotBundle(JSON.stringify(bundle));
    expect(parsed?.bot.name).toBe("Helper");
  });

  it("B-047: deleteBotWorkspaceFile blocks traversal and deletes valid workspace files", () => {
    const dir = botFilesDir("b1");
    writeFileSync(join(dir, "temp.txt"), "hi");
    expect(deleteBotWorkspaceFile("b1", "../../etc/passwd").ok).toBe(false);
    expect(deleteBotWorkspaceFile("b1", "temp.txt").ok).toBe(true);
  });
});

import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ingestBotKb, queryBotKbHybridAsync } from "./bot-kb.js";
import {
  listPeerExchanges,
  lookupPeer,
  newBotCallBudget,
  recordPeerExchange,
} from "./bot-peers.js";
import {
  appendSubThreadEntry,
  createBotSubThread,
  deleteBotSubThread,
  listBotSubThreads,
  readSubThread,
  updateBotSubThreadMeta,
} from "./bot-threads.js";
import { buildVaultCliInvocation } from "./browser/external-vault.js";
import { callHaAssist } from "./connectors/home-assistant.js";
import {
  buildMqttConnectPacket,
  buildMqttPublishPacket,
  publishMqttMessage,
} from "./connectors/mqtt.js";
import {
  deleteLocalTask,
  listGitLabIssues,
  listLocalTasks,
  parseVCardContacts,
  saveLocalTask,
} from "./connectors/tasks-contacts.js";
import { appendPptxSlideTextInPlace } from "./documents/edit-inplace.js";
import { startInboundWebhookServer, verifyWebhookHmac } from "./inbound-server.js";
import { summarizeMeetingTranscript } from "./meeting-notes.js";
import { extractPageMeta } from "./pool-web.js";
import { synthesizeWithProvider } from "./tts-providers.js";
// @ts-expect-error ESM phone www helper
import { renderIrisForms } from "../../../apps/phone/www/bots-thread-html.js";
// @ts-expect-error ESM phone www helper
import { renderRichMarkdown } from "../../../apps/phone/www/rich-markdown.js";
import * as promptLibMod from "../../../apps/phone/www/prompt-library.js";
const { filterPromptLibrary, upsertPromptTemplate } = promptLibMod as unknown as {
  filterPromptLibrary: (
    list: Array<{ id: string; title: string; tags: string[]; text: string }>,
    q?: string,
    t?: string,
  ) => Array<{ id: string; title: string; tags: string[]; text: string }>;
  upsertPromptTemplate: (
    tpl: { id?: string; title: string; tags: string; text: string },
    storage: unknown,
  ) => Array<{ id: string; title: string; tags: string[]; text: string }>;
};
// @ts-expect-error ESM phone www helper
import { computeRms } from "../../../apps/phone/www/voice-realtime.js";
// @ts-expect-error ESM phone www helper
import { matchesWakePhrase } from "../../../apps/phone/www/wake-word.js";

describe("Section B Waves B4–B6", () => {
  let tmpHome = "";
  const prevHome = process.env.IRIS_HOME;

  beforeEach(() => {
    tmpHome = mkdtempSync(join(tmpdir(), "iris-b46-"));
    process.env.IRIS_HOME = tmpHome;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(tmpHome, { recursive: true, force: true });
  });

  it("B-002: queryBotKbHybridAsync falls back cleanly when Ollama embed is unavailable", async () => {
    ingestBotKb("b1", { title: "Guide", text: "Distributed consensus requires quorum reads." });
    const offlineFetch = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const out = await queryBotKbHybridAsync("b1", "quorum consensus", 2, { fetchFn: offlineFetch });
    expect(out.mode).toBe("hash-bm25");
    expect(out.hits[0]?.title).toBe("Guide");
  });

  it("B-008: inbound HMAC webhook server verifies signatures and enforces sender allowlist", async () => {
    const secret = "test-hook-secret";
    const body = JSON.stringify({ senderId: "user-1", text: "/ping now" });
    const sig = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(verifyWebhookHmac(body, secret, sig)).toBe(true);
    expect(verifyWebhookHmac(body, secret, "sha256=bad")).toBe(false);

    const seen: string[] = [];
    const srv = await startInboundWebhookServer({
      port: 0,
      secret,
      allowlist: ["user-1"],
      onMessage: (m) => {
        seen.push(m.text);
      },
    });
    const addr = srv.address() as { port: number };
    try {
      const r401 = await fetch(`http://127.0.0.1:${addr.port}/hooks/channel/generic`, {
        method: "POST",
        body,
      });
      expect(r401.status).toBe(401);
      const r403 = await fetch(`http://127.0.0.1:${addr.port}/hooks/channel/generic`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
        body: JSON.stringify({ senderId: "stranger", text: "hi" }),
      });
      expect(r403.status).toBe(403);
      const r200 = await fetch(`http://127.0.0.1:${addr.port}/hooks/channel/generic`, {
        method: "POST",
        headers: { "x-iris-signature": sig },
        body,
      });
      expect(r200.status).toBe(200);
      expect(seen).toEqual(["/ping now"]);
    } finally {
      srv.close();
    }
  });

  it("B-012: vCard parser, local tasks CRUD, and GitLab issues client", async () => {
    const contacts = parseVCardContacts(
      "BEGIN:VCARD\nFN:Jane Doe\nORG:Acme;Corp\nEMAIL:jane@acme.test\nTEL:+15551234\nEND:VCARD",
      "jane",
    );
    expect(contacts[0]?.name).toBe("Jane Doe");
    const tasks = saveLocalTask({ title: "Ship release", due: "2026-12-25" });
    expect(tasks).toHaveLength(1);
    expect(listLocalTasks()[0]?.title).toBe("Ship release");
    expect(deleteLocalTask(tasks[0]!.id)).toHaveLength(0);
    const gl = await listGitLabIssues("org/repo", {
      token: "tok",
      fetchFn: (async () =>
        new Response(
          JSON.stringify([
            { iid: 7, title: "Bug", state: "opened", web_url: "https://gitlab.com/7" },
          ]),
          {
            status: 200,
          },
        )) as unknown as typeof fetch,
    });
    expect(gl.ok).toBe(true);
    expect(gl.issues?.[0]?.iid).toBe(7);
  });

  it("B-013: MQTT packets build cleanly, publish gates on approval, and HA Assist works", async () => {
    expect(buildMqttConnectPacket("iris1", "u", "p")[0]).toBe(0x10);
    expect(buildMqttPublishPacket("home/light", "on")[0]).toBe(0x30);
    const blocked = await publishMqttMessage({
      host: "127.0.0.1",
      topic: "a/b",
      payload: "1",
      approved: false,
    });
    expect(blocked.ok).toBe(false);
    const assist = await callHaAssist(
      { url: "http://ha.local:8123", token: "tok" },
      "Turn on office lights",
      (async () =>
        new Response(
          JSON.stringify({ response: { speech: { plain: { speech: "Turned on." } } } }),
          {
            status: 200,
          },
        )) as unknown as typeof fetch,
    );
    expect(assist.ok).toBe(true);
    expect(assist.reply).toBe("Turned on.");
  });

  it("B-015 & B-016 & B-019: page meta extraction, in-place PPTX append, and vault CLI builder", async () => {
    const meta = extractPageMeta(
      '<html><head><title>News</title><meta property="article:published_time" content="2026-12-01"></head></html>',
    );
    expect(meta.title).toBe("News");
    expect(meta.published).toBe("2026-12-01");

    const pptx = join(tmpHome, "deck.pptx");
    const zip = new JSZip();
    zip.file(
      "ppt/slides/slide1.xml",
      '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody/></p:sp></p:spTree></p:cSld></p:sld>',
    );
    writeFileSync(pptx, await zip.generateAsync({ type: "nodebuffer" }));
    await appendPptxSlideTextInPlace(pptx, 1, ["New slide note"]);
    const z2 = await JSZip.loadAsync(readFileSync(pptx));
    expect(await z2.file("ppt/slides/slide1.xml")!.async("string")).toContain("New slide note");

    expect(buildVaultCliInvocation("op", "GitHub", "password").cmd).toBe("op");
    expect(buildVaultCliInvocation("bw", "GitHub", "password").cmd).toBe("bw");
    expect(buildVaultCliInvocation("keepassxc", "GitHub", "username", "v.kdbx").cmd).toBe(
      "keepassxc-cli",
    );
  });

  it("B-024, B-025, B-027, B-030: RMS VAD, wake word, TTS provider, and meeting action items", async () => {
    expect(computeRms([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5, 4);
    expect(matchesWakePhrase("Hey, Iris! Open my notes")).toBe(true);
    expect(matchesWakePhrase("Hello world")).toBe(false);
    const tts = await synthesizeWithProvider("hi", {
      provider: "openai",
      openaiKey: "sk-test",
      fetchFn: (async () =>
        new Response(new Uint8Array([82, 73, 70, 70]), { status: 200 })) as unknown as typeof fetch,
    });
    expect(tts.ok).toBe(true);
    expect(tts.engine).toBe("openai-tts");
    const mtg = summarizeMeetingTranscript(
      "Sync",
      "Alice: We will send the Q4 report by Friday.\nBob: Everything else looks green.",
    );
    expect(mtg.speakers).toEqual(["Alice", "Bob"]);
    expect(mtg.actionItems).toHaveLength(1);
    expect(mtg.actionItems[0]?.due).toMatch(/friday/i);
  });

  it("B-034, B-036, B-042, B-045, B-048: Mermaid/LaTeX, multi-thread CRUD, prompt library, forms, peer scope", () => {
    const seq = renderRichMarkdown("```mermaid\nsequenceDiagram\nAlice->>Bob: Hello\n```");
    expect(seq).toContain("<svg");
    const cls = renderRichMarkdown("```mermaid\nclassDiagram\nclass User {\n}\n```");
    expect(cls).toContain("User");

    const t = createBotSubThread("b1", "Research Thread");
    appendSubThreadEntry("b1", t.id, { role: "user", text: "hi" });
    expect(readSubThread("b1", t.id)).toHaveLength(1);
    updateBotSubThreadMeta("b1", t.id, { starred: true, tags: ["vip"] });
    expect(listBotSubThreads("b1")[0]?.starred).toBe(true);
    expect(deleteBotSubThread("b1", t.id)).toHaveLength(0);

    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    const nextLib = upsertPromptTemplate(
      { title: "SQL Helper", tags: "data,sql", text: "Write SQL for {{q}}" },
      fakeStorage,
    );
    expect(filterPromptLibrary(nextLib, "sql", "data")[0]?.title).toBe("SQL Helper");

    const formHtml = renderIrisForms(
      '```iris-form\n{"title":"Confirm","fields":[{"name":"env","type":"select","options":["dev","prod"]}]}\n```',
    );
    expect(formHtml).toContain("irisFormCard");
    expect(formHtml).toContain("<select");

    recordPeerExchange({ fromBotId: "b1", toBotId: "b2", question: "q", answer: "a" });
    expect(listPeerExchanges("b1")[0]?.answer).toBe("a");
    const denied = lookupPeer({
      bots: [
        { id: "b2", name: "Beta", systemPrompt: "", mode: "chat", webSearch: false, createdAt: 1 },
      ],
      ref: "Beta",
      chain: ["b1"],
      budget: newBotCallBudget(),
      allowlist: ["other"],
    });
    expect(denied.ok).toBe(false);
  });
});

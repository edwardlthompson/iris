import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendBotMemory,
  botMemoryPrompt,
  deleteBotMemoryLine,
  deleteProfileFact,
  listBotMemoryLines,
  readProfileFacts,
  setProfileFact,
  updateBotMemoryLine,
} from "./bot-memory.js";
import { deleteBotSkill, listBotSkills, readBotSkill, saveBotSkill } from "./bot-skills.js";
import {
  appendGroupMessage,
  listBotGroups,
  listFileTemplates,
  readGroupMessages,
  saveBotGroup,
  saveFileTemplate,
  setPrimaryBot,
  suggestRoutineFromHistory,
} from "./bot-groups.js";
import { saveBot } from "./bots-schedules.js";
import { listBotPages, patchBotPage, readBotPage, writeBotPage } from "./bot-pages.js";
import {
  buildOAuthAuthorizeUrl,
  buildPkceChallenge,
  callHttpMcp,
  CONNECTOR_TEMPLATES,
} from "./mcp-http.js";

describe("bot parity Phases 2, 3b, 5, 6", () => {
  it("supports memory editing, shared profile facts, and portable skills (Phase 2)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p2-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      appendBotMemory("b1", "Prefers concise bullets");
      appendBotMemory("b1", "Uses TypeScript");
      expect(listBotMemoryLines("b1")).toHaveLength(2);
      expect(updateBotMemoryLine("b1", 0, "Prefers ultra-short bullets")).toBe(true);
      expect(listBotMemoryLines("b1")[0]).toBe("Prefers ultra-short bullets");
      expect(deleteBotMemoryLine("b1", 1)).toBe(true);
      expect(listBotMemoryLines("b1")).toHaveLength(1);

      setProfileFact("timezone", "America/Puerto_Rico");
      expect(readProfileFacts().timezone).toBe("America/Puerto_Rico");
      expect(botMemoryPrompt("b1")).toContain("America/Puerto_Rico");
      expect(deleteProfileFact("timezone")).toBe(true);

      saveBotSkill("Code Review", "# Code Review\nCheck edge cases and tests.");
      expect(listBotSkills().map((s) => s.slug)).toContain("code-review");
      expect(readBotSkill("code-review")?.content).toContain("Check edge cases");
      expect(deleteBotSkill("code-review")).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports primary bot, routine suggestions, group threads, and file templates (Phase 5)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p5-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const b1 = saveBot({ name: "Alpha", systemPrompt: "A" });
      const b2 = saveBot({ name: "Beta", systemPrompt: "B" });
      expect(setPrimaryBot(b2.id)?.primary).toBe(true);

      const sug = suggestRoutineFromHistory(b2.id, [
        "Summarize AI news today",
        "Check git status",
        "Summarize AI news today!",
      ]);
      expect(sug?.prompt).toContain("Summarize AI news today");

      const grp = saveBotGroup("Council", [b1.id, b2.id]);
      expect(listBotGroups()).toHaveLength(1);
      appendGroupMessage(grp.id, { sender: "You", role: "user", text: "Debate this" });
      expect(readGroupMessages(grp.id)).toHaveLength(1);

      saveFileTemplate("analyst", { name: "Analyst", systemPrompt: "Analyze deeply" });
      expect(listFileTemplates().map((t) => t.name)).toContain("Analyst");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads, writes, and patches editable bot pages in place (Phase 6)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p6-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      writeBotPage("daily-log", "# Daily Log\n\nStatus: pending\n");
      expect(listBotPages().map((p) => p.slug)).toContain("daily-log");
      const updated = patchBotPage("daily-log", "Status: pending", "Status: complete");
      expect(updated.content).toContain("Status: complete");
      expect(readBotPage("daily-log")?.title).toBe("Daily Log");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("builds OAuth 2.1 PKCE URLs and parses HTTP/SSE MCP responses (Phase 3b)", async () => {
    const pkce = buildPkceChallenge();
    expect(pkce.verifier.length).toBeGreaterThan(20);
    const url = buildOAuthAuthorizeUrl(
      CONNECTOR_TEMPLATES.gmail,
      "client-123",
      "http://127.0.0.1:7842/oauth/cb",
      pkce.challenge,
      "st1",
    );
    expect(url).toContain("code_challenge_method=S256");
    expect(url).toContain("client_id=client-123");

    const fakeSse = (async () =>
      new Response('data: {"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"search"}]}}\n\n', {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      })) as typeof fetch;
    const res = (await callHttpMcp(
      "https://example.com/mcp",
      "tools/list",
      {},
      "tok",
      fakeSse,
    )) as {
      tools: Array<{ name: string }>;
    };
    expect(res.tools[0]?.name).toBe("search");
  });
});

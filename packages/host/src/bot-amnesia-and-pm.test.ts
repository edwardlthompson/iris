import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isProviderExhausted } from "./bot-provider-holds.js";
import { appendBotThread, formatRecentBotThread } from "./bot-threads.js";
import { loadPoolSessions } from "./pool-context.js";
import { clearPoolSession, recordPoolSessionEntries } from "./pool-runtime.js";
import { formatSkillsPrompt, saveSkillPackage } from "./skill-loader.js";

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-bot-fixes-"));
  process.env.IRIS_HOME = home;
  clearPoolSession();
});

afterEach(() => {
  clearPoolSession();
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("bot-router & amnesia regression suite", () => {
  it("treats LiteLLM's wrapped Venice 402 error as provider exhaustion without flagging generic LiteLLM budget caps", () => {
    expect(
      isProviderExhausted(
        `LiteLLM pool error (402): {"error":{"message":"litellm.APIError: APIError: OpenAIException - Error code: 402\\n\\nLiteLLM: model group 'venice/hy4' failed with the error above. No fallback was attempted.","type":"invalid_request_error","param":null,"code":"402"}}`,
      ),
    ).toBe(true);
    expect(isProviderExhausted("LiteLLM 402 budget exhausted")).toBe(false);
  });

  it("compacts large skill sets into an index plus at most two keyword-matched full bodies", () => {
    const names: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const name = i === 3 ? "security-auditor" : i === 7 ? "release-manager" : `skill-${i}`;
      saveSkillPackage(
        name,
        `Handles workflow ${i} cleanly.`,
        `Detailed instructions for ${name}. `.repeat(150),
        home,
      );
      names.push(name);
    }
    const prompt = formatSkillsPrompt(names, process.cwd(), home, {
      matchText: "Run a security-auditor check for our upcoming release.",
      maxTotalChars: 10_000,
    });
    expect(prompt).toContain("Active Skills (12;");
    expect(prompt).toContain("- skill-0: Handles workflow 0 cleanly.");
    expect(prompt).toContain('<skill name="security-auditor">');
    expect(prompt).not.toContain('<skill name="skill-0">');
    expect(prompt.length).toBeLessThanOrEqual(10_050);
  });

  it("formats recent bot threads including scheduled briefings and skips placeholders, failures, and trailing duplicate user message", () => {
    appendBotThread("pa1", {
      role: "schedule",
      text: "Running Personal Assistant now…",
      at: 1,
    });
    appendBotThread("pa1", {
      role: "schedule",
      text: "Follow up with Naml Imran for Jan 9 (8 pax). Want me to draft a reply?",
      ok: true,
      at: 2,
    });
    appendBotThread("pa1", {
      role: "bot",
      text: "Stopped: failed turn",
      ok: false,
      at: 3,
    });
    appendBotThread("pa1", {
      role: "user",
      text: "Yes please. Give them 30 percent off my listed rate of $160 per person.",
      at: 4,
    });

    const formatted = formatRecentBotThread(
      "pa1",
      8,
      4_000,
      "Yes please. Give them 30 percent off my listed rate of $160 per person.",
    );
    expect(formatted).toContain("Bot (scheduled briefing): Follow up with Naml Imran");
    expect(formatted).not.toContain("Running Personal Assistant now");
    expect(formatted).not.toContain("Stopped: failed turn");
    expect(formatted).not.toContain("Owner: Yes please.");
  });

  it("keeps full multi-section replies (including trailing Next steps) without 1400-char truncation", () => {
    const body = `${"Summary paragraph. ".repeat(90)}\n\n**Next steps, if you want them**\n1. Check Node pins.\n2. Run full manifest pass.`;
    expect(body.length).toBeGreaterThan(1_700);
    appendBotThread("nb1", { role: "bot", text: body, ok: true, at: 10 });
    const formatted = formatRecentBotThread("nb1");
    expect(formatted).toContain("Next steps, if you want them");
    expect(formatted).toContain("Run full manifest pass.");
  });

  it("persists CLI and scheduled entries via recordPoolSessionEntries so pool turns remember them", () => {
    recordPoolSessionEntries("bot:pa1", [
      { role: "assistant", content: "[Scheduled briefing]\nDraft reply to Naml Imran?" },
      { role: "user", content: "Yes please, 30% off $160." },
    ]);
    const saved = loadPoolSessions().get("bot:pa1") ?? [];
    expect(saved).toHaveLength(2);
    expect(saved[0]?.content).toContain("Naml Imran");
    expect(readFileSync(join(home, "pool-sessions.json"), "utf8")).toContain("Naml Imran");
  });

  it("wires PM pool-first ordering, skipRepoContext: free, non-free/non-PM coding shaping, balanced floor, Thunderbird guard, and CLI bridges in bot-run.ts", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, "bot-run.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(src).toContain(
      'const shapeAsCoding = Boolean(coding) && bot.mode !== "chat" && !isPmBot && !free;',
    );
    expect(src).toContain(
      'isPmBot && !named && route.tier === "savings" && !disabledTiers.includes("balanced")',
    );
    expect(src).toContain("const needsPoolTools =\n    isPmBot ||");
    expect(src).toContain("skipRepoContext: free,");
    expect(src).toContain("formatRecentBotThread(bot.id, 20, 48_000, opts.text)");
    expect(src).toContain("recordPoolSessionEntries(`bot:${bot.id}`");
    expect(src).toContain("const wantsThunderbirdSnapshot =");
    expect(src).toContain("ledger-cli.js");
    const ledgerCli = readFileSync(join(here, "ledger-cli.ts"), "utf8");
    expect(ledgerCli).toContain("ledger_list");
    expect(ledgerCli).toContain("delegate_now");
  });
});

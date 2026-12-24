import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listBots } from "./bots-schedules.js";
import { handleBotExtraMessage } from "./control-bot-extras.js";

// Rule R-17 (docs/IRIS_RULES.md): a refused bundle is answered with `bot_bundle_error`, the protocol reply every client
// reads. The phone has no screen for it, by decision.
// Rule R-06 (docs/IRIS_RULES.md): bot instructions and schedule prompts over 4,000 characters are refused with the
// reason, never cut. A bundle is checked whole before anything is saved, so a refusal never leaves a half-import.

const savedHome = process.env.IRIS_HOME;
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-bundle-limit-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function bundle(systemPrompt: string, schedulePrompt?: string): string {
  return JSON.stringify({
    format: "irisbot.v1",
    exportedAt: new Date().toISOString(),
    bot: { name: "Long one", systemPrompt },
    schedules:
      schedulePrompt === undefined
        ? []
        : [{ name: "Daily", prompt: schedulePrompt, cron: "0 9 * * *", enabled: true }],
    skills: [],
  });
}

async function importBundle(json: string) {
  const replies: Array<Record<string, unknown>> = [];
  const handled = await handleBotExtraMessage(
    { type: "bot_bundle_import", json },
    (m) => replies.push(m),
    () => {},
  );
  return { handled, replies };
}

describe("over-length bot text in a bundle is refused whole (R-06)", () => {
  it("refuses instructions over 4,000 characters with the reason, and saves no bot", async () => {
    const before = listBots().length;

    const { handled, replies } = await importBundle(bundle("x".repeat(4001)));

    expect(handled).toBe(true);
    expect(replies.at(-1)).toMatchObject({ type: "bot_bundle_error" });
    expect(String(replies.at(-1)?.error)).toMatch(/4,001 characters.*limit is 4,000/);
    expect(listBots()).toHaveLength(before);
  });

  it("refuses a schedule prompt over 4,000 characters and saves no bot, even when the bot text is fine", async () => {
    const before = listBots().length;

    const { replies } = await importBundle(bundle("short instructions", "y".repeat(4001)));

    expect(replies.at(-1)).toMatchObject({ type: "bot_bundle_error" });
    expect(String(replies.at(-1)?.error)).toMatch(/4,001 characters/);
    expect(listBots()).toHaveLength(before);
  });

  it("imports exactly 4,000 characters in full", async () => {
    const { replies } = await importBundle(bundle("z".repeat(4000)));

    expect(replies.at(-1)?.type).toBe("bot_bundle_imported");
    expect(listBots().find((b) => b.name === "Long one")?.systemPrompt).toBe("z".repeat(4000));
  });
});

/** Non-test .ts files under a folder, relative to it, with forward slashes. */
function sourceFiles(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full, base));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts"))
      out.push(relative(base, full).split(sep).join("/"));
  }
  return out;
}

describe("no host source cuts saved instructions silently (R-06)", () => {
  it("only the two model-API payloads cut a prompt with slice(0, 4000); nothing saved does", () => {
    const here = fileURLToPath(new URL(".", import.meta.url));
    const cut = /\b(?:systemPrompt|prompt)\s*:\s*[^,\n]*?\.slice\(\s*0\s*,\s*4_?000\s*\)/;
    const hits = sourceFiles(here).filter((rel) => cut.test(readFileSync(join(here, rel), "utf8")));
    // bot-kb.ts and pool-semantic.ts send a prompt to a model API. They do not save what the owner typed.
    expect(hits.sort()).toEqual(["bot-kb.ts", "pool-semantic.ts"]);
  });
});

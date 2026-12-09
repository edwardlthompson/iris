import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { liveHtml, liveLabel, messageHtml } from "../www/bots-thread-html.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(here, rel), "utf8");

const BOT = { id: "bot-live", name: "Eye" };

describe("the reply that is still being written", () => {
  it("says what the model is doing, and for how long", () => {
    const since = 1_000_000;
    expect(liveLabel({ phase: "waiting", since, text: "", model: "" }, since + 3_000)).toBe(
      "Waiting for the model · 3s",
    );
    expect(liveLabel({ phase: "thinking", since, text: "", model: "" }, since + 7_400)).toBe(
      "Thinking · 7s",
    );
    expect(liveLabel({ phase: "writing", since, text: "Hi", model: "" }, since + 2_000)).toBe(
      "Writing · 2s",
    );
  });

  it("shows the text so far, escaped, under the bot's name and model", () => {
    const html = liveHtml(
      { phase: "writing", since: 0, text: "<img src=x onerror=1>", model: "pool:venice/x" },
      BOT,
      1_000,
    );
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<img");
    expect(html).toContain("Eye");
    expect(html).toContain("venice/x");
    expect(html).not.toContain("pool:");
  });

  it("offers no reply actions, since the reply is not final", () => {
    const html = liveHtml({ phase: "writing", since: 0, text: "Hi", model: "" }, BOT, 1_000);
    expect(html).toContain("live");
    expect(html).not.toContain("botsSpeakMsg");
    expect(html).not.toContain("botsShareMsg");
  });

  it("shows no text while the model is still thinking", () => {
    const html = liveHtml({ phase: "thinking", since: 0, text: "", model: "" }, BOT, 2_000);
    expect(html).toContain("Thinking · 2s");
    expect(html).not.toContain("botLiveText");
  });
});

describe("the model's reasoning shows while the reply is written, and stays collapsed after", () => {
  it("streams the reasoning open under the live reply, with the model named", () => {
    const html = liveHtml(
      {
        phase: "thinking",
        since: 0,
        text: "",
        model: "pool:venice/good",
        thinking: "Weighing <options>",
      },
      BOT,
      1_000,
    );
    expect(html).toContain('<details class="botThink" open>');
    expect(html).toContain("Weighing &lt;options&gt;");
    expect(html).not.toContain("<options>");
    expect(html).toContain("venice/good");
    expect(html).not.toContain("pool:");
  });

  it("shows no reasoning block when the model sent none", () => {
    const html = liveHtml(
      { phase: "waiting", since: 0, text: "", model: "venice/good", thinking: "" },
      BOT,
      1_000,
    );
    expect(html).not.toContain("botThink");
  });

  it("keeps a saved reply's reasoning in a block that starts shut", () => {
    const html = messageHtml(
      {
        role: "bot",
        text: "Hello",
        model: "venice/good",
        ok: true,
        at: 0,
        thinking: "Let me see.",
      },
      0,
      BOT,
    );
    expect(html).toContain('<details class="botThink"><summary>Thought process</summary>');
    expect(html).toContain("Let me see.");
    expect(html).not.toMatch(/botThink"\s+open/);
    expect(html.indexOf("botThink")).toBeLessThan(html.indexOf("Hello"));
  });

  it("gives a saved reply no reasoning block when none was recorded", () => {
    const html = messageHtml({ role: "bot", text: "Hello", ok: true, at: 0 }, 0, BOT);
    expect(html).not.toContain("botThink");
  });

  it("the Bots tab keeps the reader's choice to shut the reasoning across each repaint", () => {
    const src = read("../www/bots-tab.js");
    expect(src).toContain('querySelector("details.botThink")?.open');
    expect(src).toContain("details.open = keepOpen");
  });
});

describe("the phone routes live updates into the thread", () => {
  it("boot.js sends bot_live to the thread, and bot_thread carries the live entry too", () => {
    const boot = read("../www/boot.js");
    expect(boot).toContain('msg.type === "bot_live"');
    expect(boot).toContain("botsTab.setLive(");
  });

  it("a live update never raises a notification", () => {
    const boot = read("../www/boot.js");
    const start = boot.indexOf('msg.type === "bot_live"');
    expect(start).toBeGreaterThan(-1);
    expect(boot.slice(start, start + 200)).not.toContain("notifyShade");
  });
});

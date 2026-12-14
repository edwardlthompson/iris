import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { botSaveBundle } from "../www/bots-tab-form.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const botsTab = readFileSync(join(www, "bots-tab.js"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");
const liveEdit = readFileSync(join(www, "live-edit-ui.js"), "utf8");
const cssB = readFileSync(join(www, "css", "remote-b.css"), "utf8");

describe("saving a bot builds the bot_save_bundle the host expects", () => {
  it("creates a general chat bot with no schedule", () => {
    const out = botSaveBundle({
      form: { name: "Quick Chat", systemPrompt: "Be brief.", mode: "chat", model: undefined },
      cron: "",
      taskPrompt: "Run Quick Chat",
      notifyOn: "always",
    });
    expect(out.bot).toEqual({
      name: "Quick Chat",
      systemPrompt: "Be brief.",
      mode: "chat",
      model: undefined,
    });
    expect(out.schedule).toBeNull();
    expect(out.deleteScheduleId).toBeNull();
  });

  it("gives every schedule a name, because the host calls name.trim() on it", () => {
    const out = botSaveBundle({
      form: { name: "Morning AI Brief", systemPrompt: "Summarise.", mode: "chat" },
      cron: "0 7 * * *",
      taskPrompt: "Give me the brief",
      notifyOn: "error",
    });
    expect(out.schedule).toEqual({
      name: "Morning AI Brief",
      cron: "0 7 * * *",
      prompt: "Give me the brief",
      notifyOn: "error",
      enabled: true,
      runOnCloud: false,
    });
  });

  it("keeps the bot and schedule ids when editing", () => {
    const out = botSaveBundle({
      id: "bot_1",
      form: { name: "Brief", systemPrompt: "x", mode: "chat" },
      sched: { id: "sch_9", cron: "0 7 * * *" },
      cron: "0 8 * * *",
      taskPrompt: "t",
      notifyOn: "always",
    });
    expect(out.bot.id).toBe("bot_1");
    expect(out.schedule?.id).toBe("sch_9");
    expect(out.deleteScheduleId).toBeNull();
  });

  it("asks the host to remove the schedule when it is switched off", () => {
    const out = botSaveBundle({
      id: "bot_1",
      form: { name: "Brief", systemPrompt: "x", mode: "chat" },
      sched: { id: "sch_9", cron: "0 7 * * *" },
      cron: "",
      taskPrompt: "t",
      notifyOn: "always",
    });
    expect(out.schedule).toBeNull();
    expect(out.deleteScheduleId).toBe("sch_9");
  });

  it("is JSON-safe, so it survives the websocket send", () => {
    const out = botSaveBundle({
      form: { name: "Deep Analyst", systemPrompt: "Verify.", mode: "chat" },
      cron: "",
      taskPrompt: "",
      notifyOn: "always",
    });
    expect(JSON.parse(JSON.stringify(out))).toEqual({
      bot: { name: "Deep Analyst", systemPrompt: "Verify.", mode: "chat" },
      schedule: null,
      deleteScheduleId: null,
    });
  });
});

describe("the Bots tab calls the save action that the page provides", () => {
  it("never calls onSaveBot, which the page does not provide", () => {
    expect(botsTab).not.toContain("onSaveBot(");
    expect(boot).not.toMatch(/\bonSaveBot\b[^W]/);
  });

  it("sends the saves and imports through onSaveBotWithSchedule", () => {
    expect(botsTab.match(/actions\.onSaveBotWithSchedule\(/g)?.length).toBeGreaterThanOrEqual(3);
    expect(boot).toContain("onSaveBotWithSchedule: (bundle) =>");
  });

  it("tells the reader what is missing, rather than doing nothing", () => {
    expect(botsTab).toContain(
      'actions.onNotice?.("Give the bot a name and instructions before you save.", true);',
    );
  });
});

describe("the live view keeps its foot bar at a fixed height", () => {
  it("always draws the foot, and only hides the pill inside it", () => {
    expect(liveEdit).toContain('data-le-show-all${queue ? "" : " hidden"}');
    expect(liveEdit).not.toMatch(/return queue\s*\n?\s*\? `<button/);
  });

  it("does not collapse the foot when it is empty", () => {
    expect(cssB).not.toMatch(/#paneLiveView \.leFoot:empty/);
    expect(cssB).toMatch(/#paneLiveView \.leFoot \{[^}]*min-height: var\(--foot-bar-h\)/);
    expect(cssB).not.toMatch(/#paneLiveView \.leFoot \{[^}]*min-height: 44px/);
  });

  it("matches the height of the run card bar", () => {
    // One token sets both bars. The run card rests at its 44 px Stop button, 4 px above and below, and a
    // border: 53 px. The live foot uses the same token, so both bars rest at the same height on any screen.
    expect(cssB.match(/--foot-bar-h:/g)?.length).toBe(1);
    const bar = cssB.match(/:root \{\s*--foot-bar-h: (\d+)px;/)?.[1];
    expect(bar).toBe("53");
    expect(cssB).toMatch(/#runPin \.runCard \{[^}]*min-height: var\(--foot-bar-h\)/);
    expect(cssB).toMatch(/#runPin \.runCard \{[^}]*border-radius: 0/);
    expect(cssB).toMatch(/#runPin \.runHead \{[^}]*font-size: 15px/);
  });
});

describe("the Bots tab and the page agree on their calls", () => {
  // The methods the tab hands back to the page: the lines `    name(…) {` inside its return object.
  const tabReturn = botsTab.slice(botsTab.lastIndexOf("  return {"));
  // Both `name(…) {` methods and shorthand `name,` properties count as methods the tab hands back.
  const tabMethods = [...tabReturn.matchAll(/^ {4}(\w+)(?:\(|,$)/gm)].map((m) => m[1]);
  // The action object the page passes to createBotsTab.
  const actionsStart = boot.indexOf('createBotsTab(document.getElementById("botsView"), {');
  const actionsBlock = boot.slice(actionsStart, boot.indexOf("\n});", actionsStart));

  it("calls only methods that the tab returns", () => {
    const used = [...new Set([...boot.matchAll(/botsTab\.(\w+)\(/g)].map((m) => m[1]))];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(tabMethods).toContain(name);
  });

  it("calls only actions that the page provides", () => {
    const used = [...new Set([...botsTab.matchAll(/actions\.(\w+)/g)].map((m) => m[1]))];
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(actionsBlock).toContain(`${name}:`);
  });
});

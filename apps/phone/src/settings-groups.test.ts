import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");

const GROUPS = ["models", "agents", "look", "tools", "system"];
// Nested groups open from a top group's sub menu (SUB_GROUPS in settings-sheet.js), in this order.
const NESTED = ["schedules", "connect", "check", "protect", "data"];

// Each Settings row is one entry of the table in settingsRows: ["Name", "guide line", "group", shown, "act", html].
const rowEntries = [...settings.matchAll(/^\s*\["([^"]+)", "([^"]+)", "(\w+)", /gm)].map((m) => ({
  name: m[1],
  group: m[3],
}));

describe("Settings opens in groups, each a sub menu of its rows", () => {
  it("the top menu lists five groups, and every row sits in one of them or a nested group", () => {
    expect(GROUPS).toHaveLength(5);
    expect(rowEntries.length).toBeGreaterThanOrEqual(15);
    for (const row of rowEntries) expect([...GROUPS, ...NESTED], row.name).toContain(row.group);
  });

  it("each nested group belongs to a top group, and opens its own sub menu", () => {
    const subs = [...settings.matchAll(/\{ id: "(\w+)", parent: "(\w+)"/g)].map((m) => ({
      id: m[1],
      parent: m[2],
    }));
    expect(subs.map((s) => s.id)).toEqual(NESTED);
    for (const s of subs) expect(GROUPS, s.id).toContain(s.parent);
    expect(settings).toMatch(
      /for \(const s of SUB_GROUPS\) handlers\[s\.id\] = \(\) => showSettingsGroup\(s\.id, opts\);/,
    );
  });

  it("each group opens its own sub menu, and the top menu keeps its key", () => {
    expect(settings).toMatch(/key: `settings-\$\{groupId\}`/);
    expect(settings).toMatch(/key: "settings"/);
    expect(settings).toMatch(/handlers\[g\.id\] = \(\) => showSettingsGroup\(g\.id, opts\);/);
  });
});

describe("Tasks, Search and Voice", () => {
  it("drops the Voice row, which only pressed the Dictate button", () => {
    expect(settings).not.toMatch(/row\("voice"/);
    expect(settings).not.toMatch(/\["Voice"/);
    expect(settings).not.toMatch(/showVoiceUnavailableSheet/);
    expect(boot).not.toMatch(/onVoice:/);
  });

  it("Search asks the host for the chat list, instead of a list nothing fills", () => {
    expect(boot).not.toMatch(/knownChats/);
    expect(boot).toMatch(/onSearch: openThreadSearch,/);
    expect(boot).toMatch(/run: openThreadSearch/);
    expect(boot).toMatch(/pendingSearch = true/);
    expect(boot).toMatch(/msg\.type === "history" && pendingSearch/);
  });

  it("Tasks names what it lists, background shell sessions", () => {
    expect(settings).toMatch(/\["Tasks", "background shell sessions"/);
  });
});

describe("values are read when the menu draws, so a change shows without reopening Settings", () => {
  it("the Cloud mode row and the other values are read through now()", () => {
    expect(boot).toMatch(/cloudModeValue: \(\) => cloudModeRowValue\(cloudMode\)/);
    expect(boot).toMatch(/costsValue: \(\) => budgetRowValue\(lastBudgetSummary\)/);
    expect(settings).toMatch(/const now = \(v\) => \(typeof v === "function" \? v\(\) : v\);/);
  });
});

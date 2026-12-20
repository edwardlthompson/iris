import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { openSheet, closeSheet } = vi.hoisted(() => ({
  // openSheet returns nothing, as the real one does: code that reads its return value throws.
  openSheet: vi.fn((): undefined => undefined),
  closeSheet: vi.fn(),
}));
vi.mock("../www/shell.js", () => ({ openSheet, closeSheet }));

import { showGlobalSearchSheet } from "../www/chat-ux.js";
import { showTasksSheet } from "../www/tasks-sheet.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

type FakeEl = {
  onclick: ((ev: unknown) => void) | null;
  value: string;
  innerHTML: string;
  querySelector: (sel: string) => FakeEl | null;
  querySelectorAll: (sel: string) => FakeEl[];
  addEventListener: (type: string, fn: () => void) => void;
};

function fakeEl(): FakeEl {
  return {
    onclick: null,
    value: "",
    innerHTML: "",
    querySelector: () => fakeEl(),
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
}

let sheet: FakeEl;

beforeEach(() => {
  sheet = fakeEl();
  openSheet.mockClear();
  globalThis.document = {
    getElementById: (id: string) => (id === "sheet" ? sheet : null),
  } as unknown as Document;
});

describe("Tasks", () => {
  it("opens the task list on its own menu key and wires Kill and Refresh without reading openSheet's return", () => {
    const onKill = vi.fn();
    const onRefresh = vi.fn();
    expect(() =>
      showTasksSheet([{ id: "t1", command: "npm run dev", running: true }], { onKill, onRefresh }),
    ).not.toThrow();
    expect(openSheet).toHaveBeenCalledWith(expect.stringContaining("Background Tasks"), {
      key: "tasks",
    });

    const killButton = {
      getAttribute: (name: string) => (name === "data-kill-task" ? "t1" : null),
    };
    sheet.onclick?.({
      target: { closest: (sel: string) => (sel === "[data-kill-task]" ? killButton : null) },
    });
    expect(onKill).toHaveBeenCalledWith("t1");

    sheet.onclick?.({
      target: { closest: (sel: string) => (sel === "[data-refresh-tasks]" ? {} : null) },
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe("Search", () => {
  it("opens the thread search on its own menu key and finds the box and list the sheet drew", () => {
    const input = fakeEl();
    const list = fakeEl();
    sheet.querySelector = (sel: string) =>
      sel === "#globalSearchIn" ? input : sel === "#globalSearchList" ? list : null;
    expect(() =>
      showGlobalSearchSheet([{ id: "c1", title: "Fix the build" }], vi.fn()),
    ).not.toThrow();
    expect(openSheet).toHaveBeenCalledWith(
      expect.stringContaining("Search All Threads"),
      expect.objectContaining({ key: "search" }),
    );
  });
});

describe("Voice", () => {
  it("the Voice row is gone from Settings, so the message box's Dictate button is the only voice entry", () => {
    const boot = readFileSync(join(www, "boot.js"), "utf8");
    const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
    expect(settings).not.toMatch(/row\("voice"/);
    expect(settings).not.toMatch(/\["Voice",/);
    expect(boot).not.toMatch(/showVoiceUnavailableSheet/);
    expect(boot).not.toMatch(/startDuplexVoice/);
  });

  it("the voice explanation sheet goes with the row, so nothing opens over the menu", () => {
    const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
    expect(settings).not.toMatch(/export function showVoiceUnavailableSheet\(\)/);
    expect(settings).not.toMatch(/key: "voice-unavailable"/);
  });

  it("no menu reads openSheet's return value any more", () => {
    for (const file of ["tasks-sheet.js", "chat-ux.js"]) {
      const src = readFileSync(join(www, file), "utf8");
      expect(src, file).not.toMatch(/const body = openSheet/);
    }
  });
});

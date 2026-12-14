import { beforeEach, describe, expect, it, vi } from "vitest";

const { openSheet } = vi.hoisted(() => ({ openSheet: vi.fn((): undefined => undefined) }));
vi.mock("../www/shell.js", () => ({ openSheet, closeSheet: vi.fn() }));

import { showTasksSheet } from "../www/tasks-sheet.js";

beforeEach(() => {
  openSheet.mockClear();
  globalThis.document = { getElementById: () => null } as unknown as Document;
});

describe("the Tasks sheet draws what the host sends", () => {
  it("shows the id, command and state of each session the host lists", () => {
    showTasksSheet([{ id: "t9", command: "npm run dev", running: false, exitCode: 0 }], {});
    expect(openSheet).toHaveBeenCalledWith(expect.stringContaining("t9"), expect.anything());
    expect(openSheet).toHaveBeenCalledWith(
      expect.stringContaining("npm run dev"),
      expect.anything(),
    );
    expect(openSheet).toHaveBeenCalledWith(expect.stringContaining("exit 0"), expect.anything());
  });

  it("a list that is not an array (the old host text) draws the empty note instead of throwing", () => {
    expect(() =>
      showTasksSheet("(no active shell sessions)" as unknown as never[], {}),
    ).not.toThrow();
    expect(openSheet).toHaveBeenCalledWith(
      expect.stringContaining("No background shell sessions running."),
      expect.anything(),
    );
  });

  it("its list uses a class the settings sheet does not hide, so the rows and the empty note show", () => {
    showTasksSheet([{ id: "t9", command: "npm run dev", running: true }], {});
    // remote-a.css hides every .setGuide inside a sheet, and the Tasks sheet opens from Settings.
    expect(openSheet).toHaveBeenCalledWith(expect.stringContaining("tasksList"), expect.anything());
    expect(openSheet).toHaveBeenCalledWith(
      expect.not.stringContaining("setGuide"),
      expect.anything(),
    );
  });
});

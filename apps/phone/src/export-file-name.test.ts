import { describe, expect, it } from "vitest";
import { exportFileName, exportStamp, installExportNames } from "../www/export-file-name.js";

const AT = new Date(2026, 11, 24, 8, 45, 30);

describe("exportStamp", () => {
  it("writes the local date and time with no characters Windows rejects", () => {
    expect(exportStamp(AT)).toBe("2026-12-24_08-45-30");
  });

  it("pads every field to two digits", () => {
    expect(exportStamp(new Date(2026, 0, 2, 3, 4, 5))).toBe("2026-01-02_03-04-05");
  });
});

describe("exportFileName", () => {
  it("appends the stamp to the name and keeps the extension last", () => {
    expect(exportFileName("iris-routing-ladder.png", AT)).toBe(
      "iris-routing-ladder-2026-12-24_08-45-30.png",
    );
  });

  it("keeps the bot and skill file types at the end", () => {
    expect(exportFileName("research-bot.iris-bot.json", AT)).toBe(
      "research-bot-2026-12-24_08-45-30.iris-bot.json",
    );
    expect(exportFileName("demo.iris-skill.json", AT)).toBe(
      "demo-2026-12-24_08-45-30.iris-skill.json",
    );
  });

  it("handles a name with no extension and a name with dots in its stem", () => {
    expect(exportFileName("notes", AT)).toBe("notes-2026-12-24_08-45-30");
    expect(exportFileName("bot.memory.json", AT)).toBe("bot.memory-2026-12-24_08-45-30.json");
  });

  it("replaces characters Windows and Android reject", () => {
    expect(exportFileName("a/b:c*d?.png", AT)).toBe("a-b-c-d-2026-12-24_08-45-30.png");
  });

  it("uses a default stem when the name is empty", () => {
    expect(exportFileName("", AT)).toBe("iris-export-2026-12-24_08-45-30");
  });

  it("gives a later export a different name, so it never overwrites the earlier one", () => {
    const first = exportFileName("iris-backup.json", AT);
    const later = exportFileName("iris-backup.json", new Date(2026, 11, 24, 8, 45, 31));
    expect(later).not.toBe(first);
  });

  it("leaves a name that already carries the stamp alone", () => {
    const once = exportFileName("iris-chat-main.md", AT);
    expect(exportFileName(once, new Date(2030, 0, 1))).toBe(once);
  });

  it("cuts a very long stem so the whole name stays readable", () => {
    const name = exportFileName(`${"x".repeat(300)}.pdf`, AT);
    expect(name.length).toBeLessThanOrEqual(120 + 20 + 4);
    expect(name.endsWith("-2026-12-24_08-45-30.pdf")).toBe(true);
  });
});

describe("installExportNames", () => {
  const fakeDoc = () => {
    const handlers: Array<{ type: string; fn: (e: unknown) => void; capture: boolean }> = [];
    return {
      handlers,
      addEventListener(type: string, fn: (e: unknown) => void, capture = false) {
        handlers.push({ type, fn, capture: Boolean(capture) });
      },
    };
  };
  const markedLink = (name: string) => {
    const attrs: Record<string, string> = { "data-export-name": name };
    return {
      attrs,
      getAttribute: (k: string) => attrs[k] ?? null,
      setAttribute: (k: string, v: string) => {
        attrs[k] = v;
      },
    };
  };

  it("names a marked link when it is clicked, using the click time", () => {
    const doc = fakeDoc();
    installExportNames(doc as unknown as Document, () => AT);
    const link = markedLink("audio-overview.wav");
    const click = doc.handlers.find((h) => h.type === "click");
    expect(click?.capture).toBe(true);
    click?.fn({
      target: { closest: (sel: string) => (sel === "a[data-export-name]" ? link : null) },
    });
    expect(link.attrs.download).toBe("audio-overview-2026-12-24_08-45-30.wav");
  });

  it("ignores clicks that are not on a marked link", () => {
    const doc = fakeDoc();
    installExportNames(doc as unknown as Document, () => AT);
    const click = doc.handlers.find((h) => h.type === "click");
    expect(() => click?.fn({ target: { closest: () => null } })).not.toThrow();
    expect(() => click?.fn({ target: {} })).not.toThrow();
  });

  it("installs its listener once per document", () => {
    const doc = fakeDoc();
    installExportNames(doc as unknown as Document);
    installExportNames(doc as unknown as Document);
    expect(doc.handlers).toHaveLength(1);
  });
});

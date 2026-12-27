import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { formatBytes, saveBotDocument } from "../www/bot-documents.js";
import { docsHtml, messageHtml } from "../www/bots-thread-html.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(here, rel), "utf8");

const DOC = {
  filename: "Sales.xlsx",
  mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  base64: "UEsDBA==",
};
const BOT = { id: "b1", name: "Writer" };

describe("documents a bot made", () => {
  it("shows a size a person can read", () => {
    expect(formatBytes(812)).toBe("812 B");
    expect(formatBytes(14_336)).toBe("14 KB");
    expect(formatBytes(2_306_867)).toBe("2.2 MB");
    expect(formatBytes(-1)).toBe("");
  });

  it("saves through the native file picker when the app is native, and says whether it was saved", async () => {
    const saveDocument = vi.fn(async () => ({ saved: true, uri: "content://x" }));
    const win = {
      Capacitor: { Plugins: { IrisLink: { saveDocument } } },
    } as unknown as typeof globalThis;
    expect(await saveBotDocument(DOC, win)).toBe("saved");
    expect(saveDocument).toHaveBeenCalledWith({
      ...DOC,
      filename: expect.stringMatching(/^Sales-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.xlsx$/),
    });
  });

  it("reports a cancelled save as cancelled, not as an error", async () => {
    const win = {
      Capacitor: {
        Plugins: { IrisLink: { saveDocument: async () => ({ saved: false, cancelled: true }) } },
      },
    } as unknown as typeof globalThis;
    expect(await saveBotDocument(DOC, win)).toBe("cancelled");
  });

  it("downloads in a browser, with the file's name and type", async () => {
    const clicked: Array<{ download: string }> = [];
    const link = {
      href: "",
      download: "",
      click: () => clicked.push({ download: link.download }),
      remove: () => {},
    };
    const win = {
      atob: (s: string) => globalThis.atob(s),
      Blob: globalThis.Blob,
      URL: { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() },
      document: { createElement: () => link, body: { appendChild: () => {} } },
    } as unknown as typeof globalThis;
    expect(await saveBotDocument(DOC, win)).toBe("downloaded");
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toMatch(/^Sales-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.xlsx$/);
  });

  it("uses host Downloads fallback when running inside Tauri Desktop", async () => {
    const onHostSave = vi.fn();
    const win = {
      __TAURI_INTERNALS__: {},
      atob: (s: string) => globalThis.atob(s),
    } as unknown as typeof globalThis;
    expect(await saveBotDocument(DOC, win, { onHostSave })).toBe("saved");
    expect(onHostSave).toHaveBeenCalledWith({
      ...DOC,
      filename: expect.stringMatching(/^Sales-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.xlsx$/),
    });
  });

  it("prefers Tauri save_file_dialog over the desktop IrisLink.saveDocument reject stub", async () => {
    const invoke = vi.fn(async () => "C:\\Users\\test\\Downloads\\Sales.xlsx");
    const stubSave = vi.fn(async () => Promise.reject("not supported"));
    const win = {
      __TAURI_INTERNALS__: { invoke },
      Capacitor: { Plugins: { IrisLink: { saveDocument: stubSave } } },
    } as unknown as typeof globalThis;
    expect(await saveBotDocument(DOC, win)).toBe("saved");
    expect(invoke).toHaveBeenCalledWith(
      "save_file_dialog",
      expect.objectContaining({ base64: DOC.base64 }),
    );
    expect(stubSave).not.toHaveBeenCalled();
  });

  it("gives every save chip a 44px target in the stylesheet", () => {
    expect(read("../www/css/bots-tab.css")).toMatch(/\.botsDocChip \{[^}]*min-height: 44px;/);
  });
});

describe("thread messages from the host", () => {
  it("labels a peer's answer with the bot's name and the question it answers", () => {
    const html = messageHtml(
      { role: "peer", from: "Expert", question: "What is 2+2?", text: "Four", at: 0 },
      0,
      BOT,
    );
    expect(html).toContain('class="botMsg peer"');
    expect(html).toContain("From Expert");
    expect(html).toContain("Asked: What is 2+2?");
    expect(html).toContain("Four");
  });

  it("shows a bot's reply with its actions, and its documents as save chips", () => {
    const html = messageHtml(
      {
        role: "bot",
        text: "Here.",
        at: 1,
        attachments: [{ id: "d1", filename: "Sales.xlsx", mime: DOC.mime, bytes: 14_336 }],
      },
      3,
      BOT,
    );
    expect(html).toContain('class="botMsg bot"');
    expect(html).toContain('data-bt="speak" data-idx="3"');
    expect(html).toContain('class="botsDocChip" data-bt="doc" data-bot="b1" data-doc="d1"');
    expect(html).toContain("Sales.xlsx · 14 KB · Save");
  });

  it("escapes a file name, so a name cannot inject markup", () => {
    const chips = docsHtml(
      [{ id: "d", filename: '<img src=x onerror="a">.csv', mime: "text/csv", bytes: 1 }],
      "b1",
    );
    expect(chips).not.toContain("<img");
    expect(chips).toContain("&lt;img");
  });

  it("keeps the user's own message free of reply actions", () => {
    const html = messageHtml({ role: "user", text: "hi", at: 0 }, 0, BOT);
    expect(html).toContain('class="botMsg user"');
    expect(html).not.toContain("botsSpeakMsg");
  });

  it("renders inline image previews for image attachments and markdown images in bot replies", () => {
    const cache = new Map([["img1", "data:image/png;base64,QUJD"]]);
    const html = messageHtml(
      {
        role: "bot",
        text: "Here is your logo:\n![Iris](https://example.com/iris.png)",
        attachments: [{ id: "img1", filename: "iris.png", mime: "image/png", bytes: 2048 }],
        at: 0,
      },
      0,
      BOT,
      cache,
    );
    expect(html).toContain('class="botsInlineImg"');
    expect(html).toContain('src="https://example.com/iris.png"');
    expect(html).toContain('src="data:image/png;base64,QUJD"');
    expect(html).toContain("iris.png");
  });
});

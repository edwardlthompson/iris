import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(here, rel), "utf8");

// The native save opens Android's file picker. These guards keep the plugin, the web caller and the
// thread view in step; the picker itself runs only on a device.
describe("saving a bot's document on Android", () => {
  const plugin = read("../android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java");

  it("exposes saveDocument and opens the system file picker for it", () => {
    expect(plugin).toMatch(/@PluginMethod\s+public void saveDocument\(PluginCall call\)/);
    expect(plugin).toContain("Intent.ACTION_CREATE_DOCUMENT");
    expect(plugin).toContain('startActivityForResult(call, intent, "onSaveDocumentResult")');
  });

  it("only passes known document types to the picker", () => {
    expect(plugin).toContain("DOCUMENT_TYPES.contains(mime)");
    expect(plugin).toContain('"application/pdf"');
    expect(plugin).toContain("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });

  it("is called by the web code under the same name", () => {
    expect(read("../www/bot-documents.js")).toContain("Capacitor?.Plugins?.IrisLink?.saveDocument");
  });

  it("is wired from the chip, through the host, back to the save", () => {
    expect(read("../www/boot.js")).toContain('type: "document_get"');
    expect(read("../www/boot.js")).toContain('msg.type === "document_data"');
    expect(read("../www/bots-tab.js")).toContain(
      "actions.onSaveDocument?.({ botId: el.dataset.bot, id: el.dataset.doc })",
    );
  });

  it("reads the host's timestamp and the reply role the view expects", () => {
    const tab = read("../www/bots-tab.js");
    expect(tab).toContain("ts: e.ts ?? e.at");
    expect(tab).toContain('last?.role === "bot"');
  });
});

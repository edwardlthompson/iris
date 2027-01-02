import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanFileName,
  FILE_SAVE_PROMPT_NOTE,
  saveBotReplyFiles,
  saveFileBlocks,
} from "./bot-file-saves.js";
import { botPrompt } from "./bot-run-types.js";

describe("the save note in a chat prompt", () => {
  const bot = {
    id: "b1",
    name: "Helper",
    systemPrompt: "Be brief.",
    mode: "chat",
  } as unknown as Parameters<typeof botPrompt>[0];

  it("is left out of an ordinary turn, so the pool does not re-prompt every reply", () => {
    expect(botPrompt(bot, "What is the mpg of a Sequoia?")).not.toContain(FILE_SAVE_PROMPT_NOTE);
  });

  it("is added when the user asks to save, create, or keep a checklist or file", () => {
    expect(botPrompt(bot, "Save that table as a CSV")).toContain(FILE_SAVE_PROMPT_NOTE);
    expect(botPrompt(bot, "Keep a checklist file in Markdown")).toContain(FILE_SAVE_PROMPT_NOTE);
    expect(botPrompt(bot, "Add that to the checklist and create files")).toContain(
      FILE_SAVE_PROMPT_NOTE,
    );
    expect(botPrompt(bot, "Write checklist.md for our team")).toContain(FILE_SAVE_PROMPT_NOTE);
  });
});

describe("chat bot file saves", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-bot-saves-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("writes a file: block into the folder and replaces it with a short note", () => {
    const text = "Here it is.\n\n```file:pr-4x4.csv\nRank,Vehicle\n1,Suburban\n```\n\nDone.";
    const out = saveFileBlocks(text, dir);
    expect(readFileSync(join(dir, "pr-4x4.csv"), "utf8")).toBe("Rank,Vehicle\n1,Suburban");
    expect(out.saved).toEqual([{ name: "pr-4x4.csv", bytes: 23 }]);
    expect(out.text).toBe("Here it is.\n\nSaved `pr-4x4.csv` to your Local Files.\n\nDone.");
    expect(out.text).not.toContain("Suburban");
  });

  it("keeps CRLF line endings and an empty file", () => {
    const out = saveFileBlocks("```file:a.txt\r\nline one\r\nline two\r\n```", dir);
    expect(readFileSync(join(dir, "a.txt"), "utf8")).toBe("line one\r\nline two");
    saveFileBlocks("```file:empty.txt\n```", dir);
    expect(readFileSync(join(dir, "empty.txt"), "utf8")).toBe("");
    expect(out.failed).toEqual([]);
  });

  it("never writes outside the folder, whatever path the label gives", () => {
    const out = saveFileBlocks("```file:../../escape.csv\na\n```", dir);
    expect(out.saved.map((f) => f.name)).toEqual(["escape.csv"]);
    expect(readdirSync(dir)).toEqual(["escape.csv"]);
  });

  it("refuses reserved Windows names and empty names", () => {
    expect(cleanFileName("CON.csv")).toBeNull();
    expect(cleanFileName("  ...  ")).toBeNull();
    const out = saveFileBlocks("```file:nul\nx\n```", dir);
    expect(out.saved).toEqual([]);
    expect(out.failed).toEqual([{ name: "nul", reason: "the name is not usable" }]);
    expect(out.text).toContain("I could not save `nul`");
  });

  it("updates an existing named file in place instead of spawning (2) duplicates", () => {
    writeFileSync(join(dir, "checklist.md"), "old");
    const out = saveFileBlocks("```file:checklist.md\nupdated\n```", dir);
    expect(out.saved[0]?.name).toBe("checklist.md");
    expect(readFileSync(join(dir, "checklist.md"), "utf8")).toBe("updated");
    expect(out.text).toBe("Updated `checklist.md` in your Local Files.");
    expect(readdirSync(dir)).toEqual(["checklist.md"]);
  });

  it("auto-suffixes (2) when overwrite is false (used by unnamed spreadsheet exports)", () => {
    writeFileSync(join(dir, "data.csv"), "old");
    const out = saveFileBlocks("```file:data.csv\nnew\n```", dir, { overwrite: false });
    expect(out.saved[0]?.name).toBe("data (2).csv");
    expect(readFileSync(join(dir, "data.csv"), "utf8")).toBe("old");
    expect(readFileSync(join(dir, "data (2).csv"), "utf8")).toBe("new");
  });

  it("saves a CSV block when the user asks to save the spreadsheet, even without a label", () => {
    const reply = "Here is the table.\n\n```csv\nRank,Vehicle\n1,Suburban\n```\n\nAnything else?";
    const out = saveBotReplyFiles({
      userText: "Yes, save that CSV file to my local storage",
      text: reply,
      dir,
      now: new Date("2026-12-09T12:00:00Z"),
    });
    expect(readFileSync(join(dir, "spreadsheet-2026-12-09.csv"), "utf8")).toBe(
      "Rank,Vehicle\n1,Suburban",
    );
    expect(out.text).toBe(
      "Here is the table.\n\nSaved `spreadsheet-2026-12-09.csv` to your Local Files.\n\nAnything else?",
    );
  });

  it("leaves a CSV block alone when the user did not ask to save it", () => {
    const reply = "```csv\nA,B\n1,2\n```";
    const out = saveBotReplyFiles({ userText: "what is the mpg?", text: reply, dir });
    expect(out.text).toBe(reply);
    expect(out.saved).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("returns an ordinary reply unchanged", () => {
    const reply = "Plain answer with no file.";
    const out = saveBotReplyFiles({ userText: "save my notes as a file", text: reply, dir });
    expect(out.text).toBe(reply);
    expect(readdirSync(dir)).toEqual([]);
  });
});

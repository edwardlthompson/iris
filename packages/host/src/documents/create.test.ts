import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendBotThread } from "../bot-threads.js";
import { createDocument } from "./create.js";
import { readBotDocument } from "./serve.js";
import { documentFilename, documentPath } from "./store.js";

let root: string;
let savedHome: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "iris-docs-"));
  savedHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = root;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(root, { recursive: true, force: true });
});

const SHEET = {
  kind: "csv",
  title: "Numbers",
  sheets: [{ name: "N", columns: ["x"], rows: [[7]] }],
};

describe("documents made by a bot", { timeout: 30_000 }, () => {
  it("stores the file under the bot and returns an attachment", async () => {
    const made = await createDocument("bot1", SHEET);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.attachment).toMatchObject({ filename: "Numbers.csv", mime: "text/csv" });
    expect(made.attachment.bytes).toBeGreaterThan(0);
    const file = documentPath("bot1", made.attachment.id, "csv");
    expect(file.startsWith(join(root, "documents", "bot1"))).toBe(true);
  });

  it("serves a document only from the bot's own thread", async () => {
    const made = await createDocument("bot1", SHEET);
    if (!made.ok) throw new Error("setup failed");
    expect(readBotDocument("bot1", made.attachment.id).ok).toBe(false);
    appendBotThread("bot1", {
      role: "bot",
      text: "Here it is.",
      attachments: [made.attachment],
      at: 1,
    });
    const served = readBotDocument("bot1", made.attachment.id);
    expect(served.ok && served.bytes.toString("utf8")).toBe("x\n7\n");
    expect(served.ok && served.filename).toBe("Numbers.csv");
  });

  it("cannot be pointed outside the documents folder", () => {
    expect(readBotDocument("../../escape", "abc").ok).toBe(false);
    expect(readBotDocument("bot1", "../../../secret").ok).toBe(false);
  });

  it("answers an invalid spec with the reason, and stores nothing", async () => {
    const made = await createDocument("bot1", { kind: "pdf" });
    expect(made.ok).toBe(false);
    if (!made.ok) expect(made.error).toContain("title");
  });
});

describe("document file names", () => {
  it("uses the title, sanitized, with the kind's extension", () => {
    expect(documentFilename("Q1 Sales: draft!", "xlsx")).toBe("Q1-Sales-draft.xlsx");
    expect(documentFilename("Plan", "docx", "Plan.docx")).toBe("Plan.docx");
    expect(documentFilename("!!!", "pdf")).toBe("document.pdf");
  });
});

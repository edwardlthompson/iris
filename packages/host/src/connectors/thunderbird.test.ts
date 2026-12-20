import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  listMboxFiles,
  searchThunderbirdMail,
  thunderbirdMailRoots,
  thunderbirdSqliteEvents,
  writeMailDraft,
} from "./thunderbird.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-tb-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeProfile(): string {
  const profile = join(dir, "abc123.default");
  const local = join(profile, "Mail", "Local Folders");
  mkdirSync(local, { recursive: true });
  mkdirSync(join(profile, "ImapMail", "imap.example.com"), { recursive: true });
  writeFileSync(
    join(local, "Inbox"),
    "From a Mon\nFrom: Ana <ana@example.com>\nSubject: Invoice March\nDate: Mon, 7 Dec 2026 09:00:00 +0000\n\nThe invoice is attached.\n",
  );
  writeFileSync(
    join(profile, "ImapMail", "imap.example.com", "Work"),
    "From b Tue\nFrom: Boss <boss@corp.example>\nSubject: Invoice review\nDate: Tue, 8 Dec 2026 10:00:00 +0000\n\nPlease review the invoice.\n",
  );
  // Index files Thunderbird keeps beside each folder are not mail and must be skipped.
  writeFileSync(join(local, "Inbox.msf"), "not an mbox");
  writeFileSync(join(local, "notes.txt"), "plain text, no From line");
  return profile;
}

describe("thunderbirdMailRoots", () => {
  it("uses a configured profile folder when one is set", () => {
    const profile = makeProfile();
    const roots = thunderbirdMailRoots({ profileDir: profile });
    expect(roots).toEqual([join(profile, "Mail"), join(profile, "ImapMail")]);
  });

  it("finds profiles under APPDATA on Windows when nothing is configured", () => {
    const profilesRoot = join(dir, "Thunderbird", "Profiles");
    mkdirSync(join(profilesRoot, "xyz.default", "Mail"), { recursive: true });
    const roots = thunderbirdMailRoots({
      platform: "win32",
      appData: dir,
      home: dir,
    });
    expect(roots).toEqual([join(profilesRoot, "xyz.default", "Mail")]);
  });

  it("returns nothing when no profile exists", () => {
    expect(thunderbirdMailRoots({ platform: "linux", home: dir, appData: dir })).toEqual([]);
  });
});

describe("searchThunderbirdMail", () => {
  it("finds matching messages in local and IMAP folders, newest first", () => {
    const profile = makeProfile();
    const roots = thunderbirdMailRoots({ profileDir: profile });
    const hits = searchThunderbirdMail(roots, "invoice", 10);
    expect(hits.map((h) => h.subject)).toEqual(["Invoice review", "Invoice March"]);
    expect(hits[0]!.from).toBe("Boss <boss@corp.example>");
  });

  it("respects the limit and never reads index files", () => {
    const profile = makeProfile();
    const roots = thunderbirdMailRoots({ profileDir: profile });
    expect(searchThunderbirdMail(roots, "invoice", 1)).toHaveLength(1);
    expect(searchThunderbirdMail(roots, "msf", 10)).toEqual([]);
  });

  it("reads the tail of large mbox files without returning truncated leading messages", () => {
    const profile = join(dir, "tail.default");
    const inboxDir = join(profile, "ImapMail", "imap.example.com");
    mkdirSync(inboxDir, { recursive: true });
    const oldBody = "x".repeat(500);
    const oldMsg = `From old Mon\nFrom: Old <old@example.com>\nSubject: Old Alert\nDate: Mon, 1 Jan 2024 09:00:00 +0000\n\n${oldBody}\n`;
    const newMsg =
      "From new Tue\nFrom: New <new@example.com>\nSubject: Recent Alert\nDate: Tue, 15 Dec 2026 09:00:00 +0000\n\nAction needed today.\n";
    writeFileSync(join(inboxDir, "INBOX"), oldMsg + newMsg);

    const roots = thunderbirdMailRoots({ profileDir: profile });
    const hits = searchThunderbirdMail(roots, "alert", 10, { maxTailBytes: newMsg.length + 32 });
    expect(hits.map((h) => h.subject)).toEqual(["Recent Alert"]);
  });

  it("orders mbox files by most recently modified and deduplicates identical copies", () => {
    const profile = join(dir, "dedup.default");
    const inboxDir = join(profile, "ImapMail", "imap.example.com");
    mkdirSync(inboxDir, { recursive: true });
    const msg =
      "From a Tue\nFrom: Bank <alerts@bank.example>\nSubject: Statement ready\nDate: Tue, 15 Dec 2026 08:00:00 +0000\n\nYour statement is ready.\n";
    const older = join(inboxDir, "Archive");
    const newer = join(inboxDir, "INBOX");
    writeFileSync(older, msg);
    writeFileSync(newer, msg);
    utimesSync(older, new Date("2025-01-01T00:00:00Z"), new Date("2025-01-01T00:00:00Z"));
    utimesSync(newer, new Date("2026-12-15T10:00:00Z"), new Date("2026-12-15T10:00:00Z"));

    const roots = thunderbirdMailRoots({ profileDir: profile });
    expect(listMboxFiles(roots)).toEqual([newer, older]);
    const hits = searchThunderbirdMail(roots, "statement", 10);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.subject).toBe("Statement ready");
  });
});

describe("writeMailDraft", () => {
  it("writes an unsent .eml that Thunderbird opens as a draft", () => {
    const out = join(dir, "drafts");
    const file = writeMailDraft(
      { to: "ana@example.com", subject: "Lunch?", body: "Friday works?" },
      out,
      new Date("2026-12-10T12:00:00Z"),
    );
    const text = readFileSync(file, "utf8");
    expect(text).toContain("To: ana@example.com\r\n");
    expect(text).toContain("Subject: Lunch?\r\n");
    expect(text).toContain("X-Unsent: 1\r\n");
    expect(text.endsWith("Friday works?\r\n")).toBe(true);
    expect(readdirSync(out)).toHaveLength(1);
  });

  it("refuses a recipient that is not an address, and header injection", () => {
    const out = join(dir, "drafts");
    expect(() => writeMailDraft({ to: "not an address", subject: "x", body: "y" }, out)).toThrow(
      /recipient/,
    );
    const file = writeMailDraft(
      { to: "ana@example.com", subject: "hi\r\nBcc: spy@example.com", body: "y" },
      out,
    );
    const text = readFileSync(file, "utf8");
    expect(text).not.toMatch(/^Bcc:/m);
  });

  it("encodes a non-ASCII subject", () => {
    const file = writeMailDraft(
      { to: "ana@example.com", subject: "Café", body: "y" },
      join(dir, "drafts"),
    );
    expect(readFileSync(file, "utf8")).toContain("Subject: =?UTF-8?B?Q2Fmw6k=?=");
  });
});

describe("thunderbirdSqliteEvents", () => {
  it("reads events in window from calendar-data/cache.sqlite", async () => {
    const profile = join(dir, "cal.default");
    const calDir = join(profile, "calendar-data");
    mkdirSync(calDir, { recursive: true });
    const sqliteModule = "node:" + "sqlite";
    const { DatabaseSync } = (await import(sqliteModule)) as typeof import("node:sqlite");
    const db = new DatabaseSync(join(calDir, "cache.sqlite"));
    try {
      db.exec(
        "CREATE TABLE cal_events (title TEXT, event_start INTEGER, event_end INTEGER)",
      );
      const startMs = Date.parse("2026-12-16T13:00:00Z");
      const endMs = Date.parse("2026-12-16T20:00:00Z");
      db.prepare("INSERT INTO cal_events VALUES (?, ?, ?)").run(
        "Arecibo Tour",
        startMs * 1000,
        endMs * 1000,
      );
    } finally {
      db.close();
    }
    const evs = await thunderbirdSqliteEvents({
      profileDir: profile,
      fromMs: Date.parse("2026-12-16T12:00:00Z"),
      toMs: Date.parse("2026-12-17T12:00:00Z"),
    });
    expect(evs).toEqual([
      {
        summary: "Arecibo Tour",
        start: "2026-12-16T13:00:00.000Z",
        end: "2026-12-16T20:00:00.000Z",
      },
    ]);
  });
});

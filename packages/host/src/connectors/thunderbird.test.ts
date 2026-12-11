import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { searchThunderbirdMail, thunderbirdMailRoots, writeMailDraft } from "./thunderbird.js";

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

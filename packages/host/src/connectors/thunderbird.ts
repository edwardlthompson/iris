/**
 * Thunderbird without its window. Mail is read from the profile's mbox folders (Local Folders and
 * IMAP caches), which Thunderbird keeps on disk. Sending is not done here: a draft is written as an
 * unsent .eml file, which Thunderbird opens as a draft for the owner to send.
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { matchesMailQuery, parseMessage, splitMbox, type MailSummary } from "./mail-parse.js";

export type MailRootOptions = {
  /** A profile folder the owner set in connectors.json. Wins over discovery. */
  profileDir?: string | undefined;
  platform?: NodeJS.Platform;
  appData?: string | undefined;
  home?: string;
};

const MAX_FILE_BYTES = 256 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_DEPTH = 6;
const MAX_MESSAGES = 50_000;
const SKIP_EXT = [".msf", ".dat", ".json", ".sqlite", ".wal", ".shm"];
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** The mail folders to search: Mail and ImapMail in the configured profile, or in every profile found. */
export function thunderbirdMailRoots(opts: MailRootOptions = {}): string[] {
  if (opts.profileDir) {
    return ["Mail", "ImapMail"].map((n) => join(opts.profileDir!, n)).filter((p) => existsSync(p));
  }
  const platform = opts.platform ?? process.platform;
  const home = opts.home ?? homedir();
  const base =
    platform === "win32"
      ? join(
          opts.appData ?? process.env.APPDATA ?? join(home, "AppData", "Roaming"),
          "Thunderbird",
          "Profiles",
        )
      : platform === "darwin"
        ? join(home, "Library", "Thunderbird", "Profiles")
        : join(home, ".thunderbird");
  if (!existsSync(base)) return [];
  const roots: string[] = [];
  for (const profile of readdirSync(base)) {
    const pdir = join(base, profile);
    if (!isDir(pdir)) continue;
    for (const n of ["Mail", "ImapMail"]) {
      const p = join(pdir, n);
      if (isDir(p)) roots.push(p);
    }
  }
  return roots;
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** An mbox file starts with "From " on its first line. Index and other files do not. */
function isMbox(file: string): boolean {
  let fd: number | undefined;
  try {
    fd = openSync(file, "r");
    const buf = Buffer.alloc(5);
    const n = readSync(fd, buf, 0, 5, 0);
    return n === 5 && buf.toString("latin1") === "From ";
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Mbox files under the roots, found depth-first and capped. */
export function listMboxFiles(roots: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > MAX_DEPTH || found.length >= MAX_FILES) return;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (found.length >= MAX_FILES) return;
      const p = join(dir, name);
      if (isDir(p)) {
        walk(p, depth + 1);
        continue;
      }
      if (SKIP_EXT.some((e) => name.endsWith(e))) continue;
      try {
        if (statSync(p).size > MAX_FILE_BYTES) continue;
      } catch {
        continue;
      }
      if (isMbox(p)) found.push(p);
    }
  };
  for (const r of roots) walk(r, 0);
  return found;
}

function dateMs(value: string): number {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

/** Messages in the mbox folders that match the query, newest first. */
export function searchThunderbirdMail(
  roots: readonly string[],
  query: string,
  limit: number,
): MailSummary[] {
  const hits: MailSummary[] = [];
  let scanned = 0;
  for (const file of listMboxFiles(roots)) {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const raw of splitMbox(text)) {
      if (++scanned > MAX_MESSAGES) break;
      const msg = parseMessage(raw);
      if (matchesMailQuery(msg, query)) hits.push(msg);
    }
  }
  hits.sort((a, b) => dateMs(b.date) - dateMs(a.date));
  return hits.slice(0, Math.max(1, Math.min(limit, 20)));
}

export type DraftInput = { to: string; subject: string; body: string };

function encodeSubject(subject: string): string {
  // Line breaks in a subject would let a caller add headers, so they become spaces first.
  const flat = subject.replace(/[\r\n]+/g, " ").trim() || "(no subject)";
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(flat)) return flat;
  return `=?UTF-8?B?${Buffer.from(flat, "utf8").toString("base64")}?=`;
}

/**
 * Writes an unsent draft as an .eml file in `dir`. Thunderbird opens it as a draft (X-Unsent: 1).
 * Nothing is sent from here.
 */
export function writeMailDraft(input: DraftInput, dir: string, now: Date = new Date()): string {
  const to = input.to.trim();
  if (!EMAIL.test(to)) throw new Error("recipient must be an email address");
  mkdirSync(dir, { recursive: true });
  const subject = encodeSubject(input.subject);
  const body = input.body.replace(/\r?\n/g, "\r\n");
  const text = [
    `Date: ${now.toUTCString()}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "X-Unsent: 1",
    "",
    body,
    "",
  ].join("\r\n");
  const slug =
    input.subject
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "draft";
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const file = join(dir, `${stamp}-${slug}.eml`);
  writeFileSync(file, text, "utf8");
  return file;
}

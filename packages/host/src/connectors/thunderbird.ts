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

const MAX_MBOX_TAIL_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_BYTES = 96 * 1024 * 1024;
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

/** Mbox files under the roots, sorted by most recently modified first. */
export function listMboxFiles(roots: readonly string[]): string[] {
  const found: Array<{ path: string; mtimeMs: number }> = [];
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
      let mtimeMs: number;
      try {
        const st = statSync(p);
        if (st.size === 0) continue;
        mtimeMs = st.mtimeMs;
      } catch {
        continue;
      }
      if (isMbox(p)) found.push({ path: p, mtimeMs });
    }
  };
  for (const r of roots) walk(r, 0);
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.map((f) => f.path);
}

function dateMs(value: string): number {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

function readMboxTail(file: string, maxBytes: number): { text: string; bytesRead: number } {
  let fd: number | undefined;
  try {
    const size = statSync(file).size;
    if (size === 0) return { text: "", bytesRead: 0 };
    const start = Math.max(0, size - maxBytes);
    const len = size - start;
    fd = openSync(file, "r");
    const buf = Buffer.allocUnsafe(len);
    let offset = 0;
    while (offset < len) {
      const n = readSync(fd, buf, offset, len - offset, start + offset);
      if (n <= 0) break;
      offset += n;
    }
    let text = buf.subarray(0, offset).toString("utf8");
    if (start > 0) {
      // Advance past the truncated leading message to the first complete "From " boundary.
      const match = /\r?\nFrom /.exec(text);
      if (!match) return { text: "", bytesRead: offset };
      text = text.slice(match.index + (match[0].startsWith("\r\n") ? 2 : 1));
    }
    return { text, bytesRead: offset };
  } catch {
    return { text: "", bytesRead: 0 };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export type SearchMailOptions = {
  maxTailBytes?: number;
  maxTotalBytes?: number;
};

/** Messages in the mbox folders that match the query, newest first. */
export function searchThunderbirdMail(
  roots: readonly string[],
  query: string,
  limit: number,
  opts: SearchMailOptions = {},
): MailSummary[] {
  const cappedLimit = Math.max(1, Math.min(limit, 20));
  const maxTailBytes = opts.maxTailBytes ?? MAX_MBOX_TAIL_BYTES;
  const maxTotalBytes = opts.maxTotalBytes ?? MAX_TOTAL_BYTES;
  const hits: Array<{ msg: MailSummary; ts: number; key: string }> = [];
  let scanned = 0;
  let totalBytes = 0;
  for (const file of listMboxFiles(roots)) {
    if (scanned >= MAX_MESSAGES || totalBytes >= maxTotalBytes) break;
    const { text, bytesRead } = readMboxTail(file, maxTailBytes);
    totalBytes += bytesRead;
    if (!text) continue;
    const raws = splitMbox(text);
    for (let i = raws.length - 1; i >= 0; i -= 1) {
      if (++scanned > MAX_MESSAGES) break;
      const msg = parseMessage(raws[i]!);
      if (!matchesMailQuery(msg, query)) continue;
      const key = `${msg.date}\0${msg.from}\0${msg.subject}\0${msg.snippet}`;
      if (hits.some((h) => h.key === key)) continue;
      const ts = dateMs(msg.date);
      if (hits.length < cappedLimit) {
        hits.push({ msg, ts, key });
        hits.sort((a, b) => b.ts - a.ts);
      } else if (ts > hits[hits.length - 1]!.ts) {
        hits[hits.length - 1] = { msg, ts, key };
        hits.sort((a, b) => b.ts - a.ts);
      }
    }
  }
  return hits.map((h) => h.msg);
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

/** Local .ics calendar files cached inside Thunderbird profile calendar-data folders. */
export function thunderbirdCalendarFiles(opts: { profileDir?: string | undefined } = {}): string[] {
  const dirs = opts.profileDir ? [opts.profileDir] : [];
  if (dirs.length === 0) {
    for (const root of thunderbirdMailRoots()) {
      const parent = join(root, "..");
      if (!dirs.includes(parent)) dirs.push(parent);
    }
  }
  const files: string[] = [];
  for (const dir of dirs) {
    const calDir = join(dir, "calendar-data");
    try {
      for (const entry of readdirSync(calDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.toLowerCase().endsWith(".ics")) {
          files.push(join(calDir, entry.name));
        }
      }
    } catch {
      // ignore missing calendar-data
    }
  }
  return files;
}

export interface ThunderbirdCalEvent {
  summary: string;
  start: string;
  end: string;
}

/** Reads Thunderbird calendar events from local.sqlite / cache.sqlite (PRTime microseconds). */
export async function thunderbirdSqliteEvents(opts: {
  profileDir?: string | undefined;
  fromMs: number;
  toMs: number;
}): Promise<ThunderbirdCalEvent[]> {
  const dirs = opts.profileDir ? [opts.profileDir] : [];
  if (dirs.length === 0) {
    for (const root of thunderbirdMailRoots()) {
      const parent = join(root, "..");
      if (!dirs.includes(parent)) dirs.push(parent);
    }
  }
  let DatabaseSync: typeof import("node:sqlite").DatabaseSync;
  try {
    // Keep the "node:" prefix non-literal so bundlers (tsup/esbuild) cannot strip it to "sqlite".
    const sqliteModule = "node:" + "sqlite";
    ({ DatabaseSync } = (await import(sqliteModule)) as typeof import("node:sqlite"));
  } catch {
    return [];
  }
  const fromUs = opts.fromMs * 1000;
  const toUs = opts.toMs * 1000;
  const events: ThunderbirdCalEvent[] = [];
  for (const dir of dirs) {
    for (const dbName of ["local.sqlite", "cache.sqlite"]) {
      const dbPath = join(dir, "calendar-data", dbName);
      try {
        const db = new DatabaseSync(dbPath, { readOnly: true });
        try {
          const rows = db
            .prepare(
              "SELECT title, event_start, event_end FROM cal_events WHERE event_end >= ? AND event_start <= ? ORDER BY event_start ASC LIMIT 50",
            )
            .all(fromUs, toUs) as Array<{
            title?: string;
            event_start?: number;
            event_end?: number;
          }>;
          for (const r of rows) {
            if (!r.title || typeof r.event_start !== "number") continue;
            events.push({
              summary: r.title,
              start: new Date(Math.floor(r.event_start / 1000)).toISOString(),
              end: new Date(Math.floor((r.event_end ?? r.event_start) / 1000)).toISOString(),
            });
          }
        } finally {
          db.close();
        }
      } catch {
        // ignore missing or locked sqlite
      }
    }
  }
  return events;
}

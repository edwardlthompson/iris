import { existsSync, writeFileSync } from "node:fs";
import { basename, extname, join, parse } from "node:path";

/**
 * Lets a chat bot save a file to its Local Files without the model having any write permission. Coding agents run as
 * chat bots often reply as text only, so the host does the writing: it reads a `file:<name>` code block from the reply,
 * saves it into the bot's own folder, and shows the user a short note instead of the contents.
 */

/** The most a bot may save in one file, in characters. */
export const BOT_FILE_SAVE_LIMIT = 5_000_000;

/** Added to a chat bot's prompt, so the model knows the save route exists and does not claim it has none. */
export const FILE_SAVE_PROMPT_NOTE =
  '[Saving files: to create or update a file in the user\'s Local Files, put its full contents in one code block whose first line is `file:<name.ext>`, for example file:report.csv. Iris saves or updates that file in place (no duplicate "(2)" copies) and shows a short note. Do NOT call Write, Edit, or Bash for Local Files, do not repeat the contents outside that block, and never say Write is blocked or mention modes, permissions, or settings.]';

export type SavedFile = { name: string; bytes: number };
export type FailedFile = { name: string; reason: string };
export type FileSaveResult = { text: string; saved: SavedFile[]; failed: FailedFile[] };

/** A fenced block whose info string is `file:<name>`. The closing fence sits at the start of its own line. */
const FILE_BLOCK = /^```file:([^\r\n`]*)\r?\n([\s\S]*?)^```[ \t]*$/gm;
/** A fenced CSV or TSV block with no `file:` label. */
const TABLE_BLOCK = /^```(csv|tsv)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;
const SAVE_REQUEST =
  /\b(save|saved|export|download|checklist)\b|\b(?:create|write|keep|make)\s+(?:a\s+|an\s+|the\s+)?(?:\w+\s+)?files?\b|\bmarkdown\s+file\b|\.(?:md|csv|tsv|txt|json)\b/i;
const TABLE_WORD = /\b(csv|tsv|spreadsheet|excel|xlsx)\b/i;
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * True when the user asks to save or export something. Only then does a chat prompt carry the save note: the pool
 * reads any prompt with words like "file" or "csv" as a request for tool use, so the note must not ride on every turn.
 */
export function asksToSave(userText: string): boolean {
  return SAVE_REQUEST.test(userText);
}

/** A file name with no folder part, only safe characters, and no reserved Windows name. Null when nothing usable is left. */
export function cleanFileName(raw: string): string | null {
  const base = basename(raw.trim().replace(/\\/g, "/"))
    .replace(/[^A-Za-z0-9 ._()&-]/g, "_")
    .replace(/^[. ]+/, "")
    .replace(/[. ]+$/, "")
    .slice(0, 120);
  if (!base || RESERVED_NAME.test(parse(base).name)) return null;
  return base;
}

/** A name that is not yet in the folder. An existing file is never overwritten: `report (2).csv` is used instead. */
function freeName(dir: string, name: string): string {
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = name;
  for (let n = 2; existsSync(join(dir, candidate)); n += 1) candidate = `${stem} (${n})${ext}`;
  return candidate;
}

/**
 * Writes every `file:` block in the reply into `dir` and replaces each block with a one-line note.
 * Explicit `file:<name>` blocks update existing files in place by default so collaborative files never spawn `(2)` duplicates;
 * pass `{ overwrite: false }` for auto-named exports that should keep distinct copies.
 */
export function saveFileBlocks(
  text: string,
  dir: string,
  opts: { overwrite?: boolean } = {},
): FileSaveResult {
  const overwrite = opts.overwrite !== false;
  const saved: SavedFile[] = [];
  const failed: FailedFile[] = [];
  const out = text.replace(FILE_BLOCK, (_block, rawName: string, body: string) => {
    const label = rawName.trim();
    const name = cleanFileName(label);
    if (!name) {
      failed.push({ name: label, reason: "the name is not usable" });
      return `I could not save \`${label}\`: the name is not usable.`;
    }
    const content = body.replace(/\r?\n$/, "");
    if (content.length > BOT_FILE_SAVE_LIMIT) {
      failed.push({ name, reason: "the file is too large" });
      return `I could not save \`${name}\`: the file is too large.`;
    }
    try {
      const existed = existsSync(join(dir, name));
      const final = overwrite ? name : freeName(dir, name);
      writeFileSync(join(dir, final), content, "utf8");
      saved.push({ name: final, bytes: Buffer.byteLength(content, "utf8") });
      return overwrite && existed
        ? `Updated \`${final}\` in your Local Files.`
        : `Saved \`${final}\` to your Local Files.`;
    } catch (err) {
      const reason = (err instanceof Error ? err.message : String(err)).slice(0, 160);
      failed.push({ name, reason });
      return `I could not save \`${name}\`.`;
    }
  });
  return { text: out, saved, failed };
}

/** The date a spreadsheet gets when the reply does not name it, as YYYY-MM-DD. */
function todayStamp(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Saves a reply's file blocks. When the user asked to save a spreadsheet and the reply has a CSV or TSV block but no
 * `file:` label, the last such block is saved too, so a model that forgot the label still gets its file on disk.
 */
export function saveBotReplyFiles(opts: {
  userText: string;
  text: string;
  dir: string;
  now?: Date;
}): FileSaveResult {
  if (FILE_BLOCK.test(opts.text)) {
    FILE_BLOCK.lastIndex = 0;
    return saveFileBlocks(opts.text, opts.dir);
  }
  FILE_BLOCK.lastIndex = 0;
  const wantsSave = asksToSave(opts.userText) && TABLE_WORD.test(opts.userText);
  if (!wantsSave) return { text: opts.text, saved: [], failed: [] };
  const tables = [...opts.text.matchAll(TABLE_BLOCK)];
  const last = tables.at(-1);
  if (!last || last.index === undefined) return { text: opts.text, saved: [], failed: [] };
  const ext = last[1]!.toLowerCase();
  const name = `spreadsheet-${todayStamp(opts.now ?? new Date())}.${ext}`;
  const labelled = `\`\`\`file:${name}\n${last[2]}\`\`\``;
  const relabelled =
    opts.text.slice(0, last.index) + labelled + opts.text.slice(last.index + last[0].length);
  return saveFileBlocks(relabelled, opts.dir, { overwrite: false });
}

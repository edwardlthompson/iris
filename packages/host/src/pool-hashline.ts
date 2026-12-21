/**
 * Content-hashed line-anchor edit helper (Hashline pattern, MIT-inspired from oh-my-pi, #166).
 * Opt-in safety primitive: annotates reads with `LINE#HASH:` anchors and rejects stale edits
 * immediately if the live file drifted since the last read.
 */

import { createHash } from "node:crypto";

export function lineHash4(line: string): string {
  return createHash("sha256")
    .update(line.replace(/\r$/, ""), "utf8")
    .digest("hex")
    .slice(0, 4)
    .toUpperCase();
}

export function fileSnapshotTag(content: string): string {
  const norm = content.replace(/\r\n/g, "\n");
  return createHash("sha256").update(norm, "utf8").digest("hex").slice(0, 4).toUpperCase();
}

/** Formats source lines with compact `LINE#HASH: text` anchors and a snapshot header tag. */
export function formatHashlineRead(relPath: string, content: string): string {
  const norm = content.replace(/\r\n/g, "\n");
  const tag = fileSnapshotTag(norm);
  const lines = norm.split("\n");
  const body = lines.map((line, i) => `${i + 1}#${lineHash4(line)}: ${line}`).join("\n");
  return `[${relPath}#${tag}]\n${body}`;
}

export type HashlineOp =
  | { kind: "put_range"; start: number; end: number; lines: string[] }
  | { kind: "insert_before"; line: number; lines: string[] }
  | { kind: "insert_after"; line: number; lines: string[] };

export function applyHashlinePatch(
  content: string,
  expectedTag: string,
  ops: readonly HashlineOp[],
): { ok: true; next: string; newTag: string } | { ok: false; error: string } {
  const usesCrlf = content.includes("\r\n");
  const norm = content.replace(/\r\n/g, "\n");
  const actualTag = fileSnapshotTag(norm);
  if (expectedTag.trim().toUpperCase() !== actualTag) {
    return {
      ok: false,
      error: `Hashline stale read: expected #${expectedTag.toUpperCase()} but live file is #${actualTag}. Call read_file again before editing.`,
    };
  }
  const lines = norm.split("\n");
  // Sort bottom-to-top so earlier edits never shift later line numbers.
  const ordered = [...ops].sort((a, b) => {
    const la = a.kind === "put_range" ? a.start : a.line;
    const lb = b.kind === "put_range" ? b.start : b.line;
    return lb - la;
  });
  for (const op of ordered) {
    if (op.kind === "put_range") {
      if (op.start < 1 || op.end < op.start || op.end > lines.length) {
        return {
          ok: false,
          error: `Hashline range ${op.start}..${op.end} out of bounds (1..${lines.length}).`,
        };
      }
      lines.splice(op.start - 1, op.end - op.start + 1, ...op.lines);
    } else if (op.kind === "insert_before") {
      if (op.line < 1 || op.line > lines.length + 1) {
        return { ok: false, error: `Hashline line ${op.line} out of bounds (1..${lines.length}).` };
      }
      lines.splice(op.line - 1, 0, ...op.lines);
    } else {
      if (op.line < 0 || op.line > lines.length) {
        return { ok: false, error: `Hashline line ${op.line} out of bounds (0..${lines.length}).` };
      }
      lines.splice(op.line, 0, ...op.lines);
    }
  }
  const joined = lines.join("\n");
  const next = usesCrlf ? joined.replace(/\n/g, "\r\n") : joined;
  return { ok: true, next, newTag: fileSnapshotTag(joined) };
}

import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { jsonArray, readStateFile } from "./state-file.js";

export type InlineDiffComment = {
  id: string;
  file: string;
  line: number;
  body: string;
  author: string;
  resolved: boolean;
  createdAt: number;
};

export type WordDiffSpan = {
  kind: "same" | "add" | "del";
  text: string;
};

function commentsPath(root: string): string {
  const dir = join(resolve(root), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "diff-comments.json");
}

export function listDiffComments(root: string): InlineDiffComment[] {
  // Rule R-02: addDiffComment and resolveDiffComment write this list back, so an unreadable list is kept aside.
  return readStateFile(commentsPath(root), [] as InlineDiffComment[], (text) =>
    jsonArray<InlineDiffComment>(text),
  );
}

export function addDiffComment(
  root: string,
  input: { file: string; line: number; body: string; author?: string },
): InlineDiffComment[] {
  const list = listDiffComments(root);
  list.push({
    id: `dc-${randomUUID().slice(0, 8)}`,
    file: String(input.file || "").replace(/\\/g, "/"),
    line: Math.max(1, Math.round(Number(input.line) || 1)),
    body: String(input.body || "").slice(0, 1000),
    author: String(input.author || "owner").slice(0, 40),
    resolved: false,
    createdAt: Date.now(),
  });
  writeFileSync(commentsPath(root), JSON.stringify(list, null, 2), "utf8");
  return list;
}

export function resolveDiffComment(root: string, id: string, resolved = true): InlineDiffComment[] {
  const list = listDiffComments(root).map((c) => (c.id === id ? { ...c, resolved } : c));
  writeFileSync(commentsPath(root), JSON.stringify(list, null, 2), "utf8");
  return list;
}

/** Lightweight token-level LCS word diff for highlighting exact changed spans inside a diff line (A-024). */
export function computeWordDiff(before: string, after: string): WordDiffSpan[] {
  const a = String(before || "").split(/(\s+)/);
  const b = String(after || "").split(/(\s+)/);
  const m = a.length;
  const n = b.length;
  if (m * n > 40_000) {
    return [
      ...(before ? [{ kind: "del" as const, text: before }] : []),
      ...(after ? [{ kind: "add" as const, text: after }] : []),
    ];
  }
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i]![j] = a[i] === b[j] ? 1 + dp[i + 1]![j + 1]! : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const spans: WordDiffSpan[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      spans.push({ kind: "same", text: a[i]! });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      spans.push({ kind: "del", text: a[i]! });
      i += 1;
    } else {
      spans.push({ kind: "add", text: b[j]! });
      j += 1;
    }
  }
  while (i < m) spans.push({ kind: "del", text: a[i++]! });
  while (j < n) spans.push({ kind: "add", text: b[j++]! });
  return spans.reduce<WordDiffSpan[]>((acc, s) => {
    const prev = acc.at(-1);
    if (prev && prev.kind === s.kind) prev.text += s.text;
    else if (s.text) acc.push({ ...s });
    return acc;
  }, []);
}

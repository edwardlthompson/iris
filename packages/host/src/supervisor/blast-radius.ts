/**
 * LSP `find_references` Caller Impact Card (#105).
 * Detects changed `export` declarations after an edit and queries `runLspTool`
 * (`find_references`) within a strict 1,500ms timeout cap so callers across the
 * repo are surfaced immediately inline.
 */

import { runLspTool } from "../pool-lsp.js";

export const BLAST_RADIUS_TIMEOUT_MS = 1_500;

const EXPORT_DECL_RE =
  /^\s*export\s+(?:async\s+)?(?:function|class|interface|type|const|let|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)(.*)$/;

export type ChangedExportSymbol = {
  name: string;
  line: number;
  column: number;
};

/** Identify exported symbols whose signature line changed or disappeared between `before` and `after`. */
export function detectChangedExports(
  beforeContent: string,
  afterContent: string,
): ChangedExportSymbol[] {
  const beforeMap = new Map<string, string>();
  for (const line of String(beforeContent || "").split(/\r?\n/)) {
    const m = EXPORT_DECL_RE.exec(line);
    if (m?.[1]) beforeMap.set(m[1], line.trim());
  }
  if (beforeMap.size === 0) return [];

  const afterLines = String(afterContent || "").split(/\r?\n/);
  const afterMap = new Map<string, { sig: string; line: number; col: number }>();
  afterLines.forEach((line, idx) => {
    const m = EXPORT_DECL_RE.exec(line);
    if (m?.[1]) {
      const col = line.indexOf(m[1]) + 1;
      afterMap.set(m[1], { sig: line.trim(), line: idx + 1, col: Math.max(1, col) });
    }
  });

  const changed: ChangedExportSymbol[] = [];
  for (const [sym, oldSig] of beforeMap.entries()) {
    const cur = afterMap.get(sym);
    if (cur && cur.sig !== oldSig) {
      changed.push({ name: sym, line: cur.line, column: cur.col });
    }
  }
  return changed.slice(0, 3);
}

/** Build a compact Caller Impact Card within `timeoutMs` (default 1,500ms) when an export signature changes. */
export async function computeExportBlastRadiusCard(opts: {
  relPath: string;
  beforeContent: string;
  afterContent: string;
  repoRoot: string;
  timeoutMs?: number;
  lspRunner?: typeof runLspTool;
}): Promise<string> {
  const changed = detectChangedExports(opts.beforeContent, opts.afterContent);
  if (changed.length === 0) return "";

  const runner = opts.lspRunner ?? runLspTool;
  const timeout = opts.timeoutMs ?? BLAST_RADIUS_TIMEOUT_MS;
  const normSelf = opts.relPath.replace(/\\/g, "/");
  const impactLines: string[] = [];

  for (const sym of changed) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const raw = await Promise.race<string>([
        runner(
          { action: "find_references", path: normSelf, line: sym.line, column: sym.column },
          opts.repoRoot,
        ),
        new Promise<string>((res) => {
          timer = setTimeout(() => res(""), timeout);
        }),
      ]);
      if (!raw) continue;
      const externalRefs = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(
          (l) =>
            l &&
            !l.startsWith("References ") &&
            !l.startsWith("No ") &&
            !l.startsWith(`${normSelf}:`),
        )
        .slice(0, 6);
      if (externalRefs.length > 0) {
        impactLines.push(`- \`${sym.name}\` callers:\n  ${externalRefs.join("\n  ")}`);
      }
    } catch {
      /* fail-open on LSP errors */
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (impactLines.length === 0) return "";
  return `\n📋 Caller Impact Card (signature changed in ${normSelf} — verify external callers compile):\n${impactLines.join("\n")}`;
}

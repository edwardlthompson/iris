/**
 * Turns one finished tool call into evidence-ledger entries for pool-guard-evidence.ts. Pure. Only changes and
 * commands are recorded; reads are not, so the ledger shows what the run changed and what it ran.
 */
import type { GuardEntry } from "./pool-guard-evidence.js";
import { repairToolCallArguments } from "./pool-tool-repair.js";

export type ToolOutcome = { result: string; failed: boolean };

function parseArgs(raw: string | undefined): Record<string, unknown> {
  return repairToolCallArguments(raw || "");
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** The files a propose_patch reply lists as applied: "Applied a.kt, b.kt". */
function appliedPaths(result: string): string[] {
  return result
    .replace(/^Applied\s+/, "")
    .split(/,\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** A refused or denied call never ran, so it is not evidence of anything. */
const REFUSED = /^(?:Denied|Rejected:|Blocked)/;

/**
 * Entries for one finished call, numbered from `nextSeq`. Accepts optional `repairedArgs`
 * so the ledger always records the exact arguments executed (single source of truth).
 */
export function ledgerEntries(
  nextSeq: number,
  name: string,
  rawArgs: string | undefined,
  out: ToolOutcome,
  repairedArgs?: Record<string, unknown>,
): GuardEntry[] {
  const args = repairedArgs ?? parseArgs(rawArgs);
  const ok = !out.failed && !REFUSED.test(out.result);
  if (name === "edit_file" || name === "write_file" || name === "ast_rewrite") {
    return [{ seq: nextSeq, kind: "write", name, path: text(args.path), ok, output: out.result }];
  }
  if (name === "atomic_edit") {
    const ops = Array.isArray(args.edits) ? args.edits : [];
    const paths = [
      ...new Set(
        ops
          .map((op) => (op && typeof op === "object" ? text((op as { path?: unknown }).path) : ""))
          .filter(Boolean),
      ),
    ];
    if (paths.length === 0) {
      return [{ seq: nextSeq, kind: "write", name, path: text(args.path), ok, output: out.result }];
    }
    return paths.map((path, i) => ({
      seq: nextSeq + i,
      kind: "write" as const,
      name,
      path,
      ok,
      output: out.result,
    }));
  }
  if (name === "delete_file") {
    return [{ seq: nextSeq, kind: "delete", name, path: text(args.path), ok, output: out.result }];
  }
  if (name === "propose_command") {
    return [
      { seq: nextSeq, kind: "command", name, command: text(args.command), ok, output: out.result },
    ];
  }
  if (name === "propose_patch" && ok) {
    return appliedPaths(out.result).map((path, i) => ({
      seq: nextSeq + i,
      kind: "write" as const,
      name,
      path,
      ok,
      output: out.result,
    }));
  }
  return [];
}

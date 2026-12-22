/**
 * Ledger-backed `finish_turn` completion contract (#100).
 * Cross-checks every claimed `R1..Rn` item, modified file path, and verification
 * command against the host's real `modifiedPaths` and `guardLedger`.
 */

import type { GuardEntry } from "../pool-guard-evidence.js";
import type { RequirementItem } from "./requirements.js";

export type FinishTurnItemClaim = {
  id: string;
  status: "met" | "deferred";
  filesChanged?: string[] | undefined;
  verificationCmd?: string | undefined;
  note?: string | undefined;
};

export type FinishTurnValidation = {
  ok: boolean;
  updatedChecklist: RequirementItem[];
  violations: string[];
  summary: string;
};

function normPath(p: string): string {
  return String(p || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .toLowerCase();
}

function pathMatchesLedger(
  claimed: string,
  realModified: ReadonlySet<string>,
  ledger: readonly GuardEntry[],
): boolean {
  const target = normPath(claimed);
  if (!target) return false;
  const base = target.split("/").pop() ?? target;
  for (const real of realModified) {
    const nr = normPath(real);
    if (
      nr === target ||
      nr.endsWith(`/${target}`) ||
      (base.length >= 4 && nr.endsWith(`/${base}`)) ||
      nr === base
    ) {
      return true;
    }
  }
  for (const e of ledger) {
    if (e.kind !== "command" && e.ok && e.path) {
      const np = normPath(e.path);
      if (np === target || np.endsWith(`/${target}`) || np === base) return true;
    }
  }
  return false;
}

const CMD_PREAMBLE_RE =
  /^(?:cd|\/d|cmd|\/c|\/s|powershell(?:\.exe)?|pwsh(?:\.exe)?|bash|sh|&&|\|\||[;|]|2>&1|--no-daemon|--continue|--offline)$/i;

function meaningfulCmdTokens(cmd: string): string[] {
  const raw = String(cmd || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const tok = raw[i]!;
    if (tok === "cd") {
      // Skip `cd [/d] <dir>` so `cd /d examples\android` never satisfies an unrelated verification command.
      if (raw[i + 1] === "/d") i += 1;
      i += 1;
      continue;
    }
    if (CMD_PREAMBLE_RE.test(tok) || /^[a-z_][a-z0-9_]*=/.test(tok)) continue;
    out.push(tok.replace(/^["']|["']$/g, ""));
    if (out.length >= 6) break;
  }
  return out;
}

function cmdPassedInLedger(claimedCmd: string, ledger: readonly GuardEntry[]): boolean {
  const needle = String(claimedCmd || "")
    .trim()
    .toLowerCase();
  if (!needle) return true;
  const tokens = meaningfulCmdTokens(needle);
  return ledger.some((e) => {
    if (e.kind !== "command" || !e.ok || !e.command) return false;
    const ran = e.command.toLowerCase();
    return ran.includes(needle) || (tokens.length > 0 && tokens.every((t) => ran.includes(t)));
  });
}

export function parseFinishTurnArgs(raw: Record<string, unknown>): {
  summary: string;
  items: FinishTurnItemClaim[];
  openRisks: string[];
} {
  const summary = typeof raw.summary === "string" ? raw.summary.trim() : "";
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: FinishTurnItemClaim[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim().toUpperCase() : "";
    if (!id) continue;
    const status = obj.status === "deferred" ? "deferred" : "met";
    const filesChanged = Array.isArray(obj.filesChanged)
      ? obj.filesChanged.map((f) => String(f || "").trim()).filter(Boolean)
      : [];
    const verificationCmd =
      typeof obj.verificationCmd === "string" ? obj.verificationCmd.trim() : undefined;
    const note = typeof obj.note === "string" ? obj.note.trim() : undefined;
    items.push({ id, status, filesChanged, verificationCmd, note });
  }
  const openRisks = Array.isArray(raw.openRisks)
    ? raw.openRisks.map((r) => String(r || "").trim()).filter(Boolean)
    : [];
  return { summary, items, openRisks };
}

/** Validate `finish_turn` claims against actual modified files and passed ledger commands. */
export function validateFinishTurn(
  rawArgs: Record<string, unknown>,
  ctx: {
    checklist: readonly RequirementItem[];
    modifiedPaths: ReadonlySet<string>;
    otherRepoEdits?: ReadonlySet<string>;
    guardLedger: readonly GuardEntry[];
    requireAllMet?: boolean;
  },
): FinishTurnValidation {
  const parsed = parseFinishTurnArgs(rawArgs);
  const allModified = new Set<string>([
    ...ctx.modifiedPaths,
    ...(ctx.otherRepoEdits ? [...ctx.otherRepoEdits] : []),
  ]);
  const violations: string[] = [];
  const byId = new Map(parsed.items.map((i) => [i.id, i]));

  const updatedChecklist: RequirementItem[] = ctx.checklist.map((req) => {
    const claim = byId.get(req.id.toUpperCase());
    if (!claim) {
      violations.push(`Missing requirement ${req.id} ("${req.text.slice(0, 90)}") in finish_turn.`);
      return { ...req, status: "unmet" };
    }
    if (claim.status === "deferred") {
      if (ctx.requireAllMet && (!claim.note || claim.note.length < 8)) {
        violations.push(`${req.id} was marked deferred without a concrete blocker explanation.`);
        return { ...req, status: "unmet" };
      }
      return { ...req, status: "deferred", note: claim.note };
    }
    for (const fp of claim.filesChanged ?? []) {
      if (!pathMatchesLedger(fp, allModified, ctx.guardLedger)) {
        violations.push(`${req.id} cites file "${fp}" which was never modified in this turn.`);
      }
    }
    if (claim.verificationCmd && !cmdPassedInLedger(claim.verificationCmd, ctx.guardLedger)) {
      violations.push(
        `${req.id} cites verification command "${claim.verificationCmd}" which did not run and pass.`,
      );
    }
    return {
      ...req,
      status: "met",
      filesChanged: claim.filesChanged,
      verificationCmd: claim.verificationCmd,
      note: claim.note,
    };
  });

  // Also check unclaimed Hallucinated R# ids if checklist was empty
  for (const claim of parsed.items) {
    for (const fp of claim.filesChanged ?? []) {
      if (ctx.checklist.length === 0 && !pathMatchesLedger(fp, allModified, ctx.guardLedger)) {
        violations.push(`Claimed file "${fp}" was never modified in this turn.`);
      }
    }
    if (
      ctx.checklist.length === 0 &&
      claim.verificationCmd &&
      !cmdPassedInLedger(claim.verificationCmd, ctx.guardLedger)
    ) {
      violations.push(
        `Claimed verification command "${claim.verificationCmd}" did not run and pass.`,
      );
    }
  }

  return {
    ok: violations.length === 0,
    updatedChecklist,
    violations,
    summary:
      parsed.summary ||
      `${updatedChecklist.filter((r) => r.status === "met").length}/${updatedChecklist.length} requirements verified.`,
  };
}

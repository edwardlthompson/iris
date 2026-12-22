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

const RELEASE_REQ_RE = /\b(?:release|publish|cut\s+v?\d|create\s+(?:a\s+)?tag)\b/i;
const RELEASE_FALSE_POSITIVE_RE =
  /\b(?:release\s+(?:notes?|branch|mode|build|key|config|apk|exe|binary|manifest)|memory\s+release|press\s+release)\b/i;
const RELEASE_VERIFY_CMD_RE =
  /\b(?:git\s+tag|git\s+ls-remote\s+--tags|gh\s+release\s+(?:view|list|create|upload)|gh\s+pr\s+(?:merge|view|list|create)|gh\s+run\s+(?:view|list|watch)|npm\s+publish|cargo\s+publish)\b/i;

function singleCmdPassedInLedger(subCmd: string, ledger: readonly GuardEntry[]): boolean {
  const needle = subCmd.trim().toLowerCase();
  if (!needle) return true;
  const tokens = meaningfulCmdTokens(needle);
  return ledger.some((e) => {
    if (e.kind !== "command" || !e.ok || !e.command) return false;
    const ran = e.command.toLowerCase();
    return ran.includes(needle) || (tokens.length > 0 && tokens.every((t) => ran.includes(t)));
  });
}

function cmdPassedInLedger(claimedCmd: string, ledger: readonly GuardEntry[]): boolean {
  const needle = String(claimedCmd || "")
    .trim()
    .toLowerCase();
  if (!needle) return true;
  if (singleCmdPassedInLedger(needle, ledger)) return true;
  // T28: accept a chained claim when every meaningful sub-command passed individually.
  const parts = needle
    .split(/\s*(?:&&|;)\s*/)
    .map((p) => p.trim())
    .filter((p) => meaningfulCmdTokens(p).length > 0);
  return parts.length >= 2 && parts.every((p) => singleCmdPassedInLedger(p, ledger));
}

function isReleaseRequirement(text: string): boolean {
  return RELEASE_REQ_RE.test(text) && !RELEASE_FALSE_POSITIVE_RE.test(text);
}

function hasReleaseVerificationInLedger(ledger: readonly GuardEntry[]): boolean {
  return ledger.some(
    (e) => e.kind === "command" && e.ok && e.command && RELEASE_VERIFY_CMD_RE.test(e.command),
  );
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
    if (isReleaseRequirement(req.text) && !hasReleaseVerificationInLedger(ctx.guardLedger)) {
      violations.push(
        `${req.id} claims release/publish is met without verifying tag/release/PR/CI state (run git tag, gh release view, gh pr list, or gh run list — pushing to main with release-please is NOT a completed release; mark it deferred with the real blocker if blocked).`,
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

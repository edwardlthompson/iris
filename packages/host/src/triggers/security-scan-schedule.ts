import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { type AuditFinding, formatAuditComment, runPnpmAudit } from "../security-scan.js";

/**
 * The scheduled dependency scan (FU-04, GAP-06). On each interval the audit runs for one repo. When it finds something,
 * the host keeps the count and sends the phones a proposal with the comment text. Nothing is posted on its own: the
 * owner's confirmed post (control security_scan_post, with confirm: true) is the only way a comment reaches a PR.
 *
 * The due check and the merge are pure or file-only, so the tests run with a fake audit and no network.
 */

/** The scheduler looks at the list once a minute. A scan is due when its interval has passed since its last run. */
export const SCAN_CHECK_MS = 60_000;
/** The shortest and longest intervals, in hours. A scan more often than hourly is noise; a scan rarer than weekly is stale. */
export const SCAN_MIN_HOURS = 1;
export const SCAN_MAX_HOURS = 168;
/** The most scheduled scans one host keeps. A list longer than this is a sign of a mistake, not a need. */
export const SCAN_SCHEDULE_CAP = 5;
/** The largest PR number a scan may propose to, the same bound postAuditComment checks. */
const PR_MAX = 10_000_000;

export type ScanSchedule = {
  id: string;
  /** Absolute path of the repo the audit runs in. */
  root: string;
  /** The PR the owner would post the comment to. */
  pr: number;
  everyHours: number;
  createdAt: number;
  lastRunAt?: number | undefined;
  /** Findings in the last run that worked. Zero is a clean run. */
  lastTotal?: number | undefined;
  /** The last run's error, when it failed. Cleared by the next run that works. */
  lastError?: string | undefined;
};

/** A scan that found something. The phone shows it, and the owner decides whether to post it. */
export type ScanProposal = {
  id: string;
  root: string;
  pr: number;
  total: number;
  /** The comment the post would send, already formatted and capped. */
  text: string;
  at: number;
};

/** What one audit run returns. The same shape runPnpmAudit returns, so production passes it straight through. */
export type ScanRun = { ok: true; findings: AuditFinding[] } | { ok: false; error: string };

export type ScanAddResult = { ok: true; schedule: ScanSchedule } | { ok: false; error: string };

export function scanScheduleFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "security-scan-schedules.json");
}

function isSchedule(value: unknown): value is ScanSchedule {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.root === "string" &&
    typeof v.pr === "number" &&
    typeof v.everyHours === "number" &&
    typeof v.createdAt === "number"
  );
}

/** The saved schedules. A corrupt file throws, so a caller never overwrites it with an empty list. */
export function loadScanSchedules(file: string): ScanSchedule[] {
  if (!existsSync(file)) return [];
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) throw new Error("security-scan-schedules.json is not a list.");
  return parsed.filter(isSchedule);
}

export function saveScanSchedules(file: string, list: ScanSchedule[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

/** Checks a new schedule's input. A root must be an absolute existing folder, and the PR a whole number in range. */
export function checkScanInput(input: {
  root: string;
  pr: number;
  everyHours: number;
}): string | null {
  if (!isAbsolute(input.root) || !existsSync(input.root) || !statSync(input.root).isDirectory()) {
    return "The repo folder must be an absolute path to a folder that exists.";
  }
  if (!Number.isInteger(input.pr) || input.pr < 1 || input.pr > PR_MAX)
    return "A PR number is needed.";
  if (
    !Number.isInteger(input.everyHours) ||
    input.everyHours < SCAN_MIN_HOURS ||
    input.everyHours > SCAN_MAX_HOURS
  ) {
    return `The interval must be a whole number of hours from ${SCAN_MIN_HOURS} to ${SCAN_MAX_HOURS}.`;
  }
  return null;
}

/** Adds one schedule, unless the list is full or the input is wrong. A corrupt file is reported, not overwritten. */
export function addScanSchedule(
  file: string,
  input: { root: string; pr: number; everyHours: number },
  now: number,
  newId: () => string = () => `ss-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
): ScanAddResult {
  const problem = checkScanInput(input);
  if (problem) return { ok: false, error: problem };
  let list: ScanSchedule[];
  try {
    list = loadScanSchedules(file);
  } catch {
    return {
      ok: false,
      error: "security-scan-schedules.json could not be read, so nothing was changed.",
    };
  }
  if (list.length >= SCAN_SCHEDULE_CAP) {
    return { ok: false, error: `At most ${SCAN_SCHEDULE_CAP} scheduled scans. Remove one first.` };
  }
  const schedule: ScanSchedule = {
    id: newId(),
    root: input.root,
    pr: input.pr,
    everyHours: input.everyHours,
    createdAt: now,
  };
  saveScanSchedules(file, [...list, schedule]);
  return { ok: true, schedule };
}

export function removeScanSchedule(file: string, id: string): boolean {
  const list = loadScanSchedules(file);
  const kept = list.filter((s) => s.id !== id);
  if (kept.length === list.length) return false;
  saveScanSchedules(file, kept);
  return true;
}

/** A schedule is due when it has never run, or its interval has passed since its last run. */
export function scanIsDue(s: ScanSchedule, now: number): boolean {
  return s.lastRunAt === undefined || now - s.lastRunAt >= s.everyHours * 3_600_000;
}

const proposalEvents = new EventEmitter();

/** A scan found something. The control layer sends it to the phones. */
export function onScanProposal(listener: (p: ScanProposal) => void): () => void {
  proposalEvents.on("proposal", listener);
  return () => proposalEvents.off("proposal", listener);
}

export function emitScanProposal(p: ScanProposal): void {
  proposalEvents.emit("proposal", p);
}

/**
 * One pass over the due schedules. Each due scan runs once, and its result is merged into a fresh read of the file, so
 * a schedule added or removed during a scan is not lost. A run that fails records its error and still counts as run, so
 * a broken repo is not retried every minute. A proposal is sent only when the scan found something.
 */
export async function tickSecurityScans(
  file: string,
  now: number,
  deps: { run: (root: string) => Promise<ScanRun>; onProposal: (p: ScanProposal) => void },
): Promise<void> {
  let list: ScanSchedule[];
  try {
    list = loadScanSchedules(file);
  } catch {
    return;
  }
  const updates = new Map<string, ScanSchedule>();
  const proposals: ScanProposal[] = [];
  for (const s of list) {
    if (!scanIsDue(s, now)) continue;
    const res = await deps.run(s.root);
    if (!res.ok) {
      updates.set(s.id, { ...s, lastRunAt: now, lastError: res.error });
      continue;
    }
    const total = res.findings.length;
    updates.set(s.id, { ...s, lastRunAt: now, lastTotal: total, lastError: undefined });
    if (total > 0) {
      proposals.push({
        id: s.id,
        root: s.root,
        pr: s.pr,
        total,
        text: formatAuditComment(res.findings),
        at: now,
      });
    }
  }
  if (updates.size === 0) return;
  let latest: ScanSchedule[];
  try {
    latest = loadScanSchedules(file);
  } catch {
    return;
  }
  saveScanSchedules(
    file,
    latest.map((s) => updates.get(s.id) ?? s),
  );
  for (const p of proposals) {
    try {
      deps.onProposal(p);
    } catch {
      /* a listener failure must not stop the pass */
    }
  }
}

/** The production run: the real audit in the schedule's repo. Exported so the runner and the control share one default. */
export function defaultScanRun(root: string): Promise<ScanRun> {
  return runPnpmAudit(root);
}

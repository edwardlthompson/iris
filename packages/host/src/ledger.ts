/**
 * Bot-team delegation ledger (`~/.iris/ledger/rows.json`, S87-03).
 * Atomic JSON writes, strict Zod validation, `IRIS_HOME` honoured.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";

export const LEDGER_BRIEF_MAX = 400;

export const LedgerApprovalEnum = z.enum(["ultra", "ask", "auto", "turbo"]);
export const LedgerToolKindEnum = z.enum([
  "read",
  "search",
  "write",
  "shell",
  "browser",
  "peer",
  "ledger",
]);
export const LedgerNotifyEnum = z.enum(["always", "change", "error", "silent"]);
export const LedgerInterruptEnum = z.enum(["silent", "badge", "notify", "urgent"]);
export const LedgerStatusEnum = z.enum(["proposed", "active", "paused", "blocked", "done"]);

export const LedgerRowSchema = z.object({
  id: z.string().min(1).max(64),
  assigneeBotId: z.string().min(1).max(64),
  brief: z.string().min(1).max(LEDGER_BRIEF_MAX),
  allowedToolKinds: z.array(LedgerToolKindEnum).min(1),
  approval: LedgerApprovalEnum,
  trigger: z.string().min(1).max(120),
  tz: z.string().min(1).max(64).default("UTC"),
  doneWhen: z.string().min(1).max(240),
  check: z.string().max(240).default(""),
  notify: LedgerNotifyEnum.default("change"),
  interrupt: LedgerInterruptEnum.default("badge"),
  endsAt: z.string().max(64).nullable().default(null),
  reviewEvery: z.string().max(64).nullable().default(null),
  status: LedgerStatusEnum.default("proposed"),
  routineId: z.string().max(64).nullable().default(null),
  lastRunId: z.string().max(64).nullable().default(null),
  ownerApproved: z.boolean().default(false),
  dependsOn: z.array(z.string().min(1).max(64)).optional(),
  createdAt: z.number().int().nonnegative(),
});

export type LedgerRow = z.infer<typeof LedgerRowSchema>;
export type LedgerRowInput = z.input<typeof LedgerRowSchema>;
export type LedgerToolKind = z.infer<typeof LedgerToolKindEnum>;
export type LedgerApproval = z.infer<typeof LedgerApprovalEnum>;
export type LedgerStatus = z.infer<typeof LedgerStatusEnum>;

export const LedgerFileSchema = z.array(LedgerRowSchema);

export function ledgerFilePath(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "ledger");
  return join(dir, "rows.json");
}

function writeAtomic(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(tmp, content, "utf8");
  renameSync(tmp, file);
}

/** Read and validate all ledger rows from `~/.iris/ledger/rows.json`. */
export function listLedgerRows(filePath = ledgerFilePath()): LedgerRow[] {
  if (!existsSync(filePath)) return [];
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  return LedgerFileSchema.parse(raw);
}

/** Atomically replace all ledger rows after full Zod validation. */
export function writeLedgerRows(
  rows: readonly LedgerRowInput[],
  filePath = ledgerFilePath(),
): LedgerRow[] {
  const validated = LedgerFileSchema.parse(rows);
  writeAtomic(filePath, `${JSON.stringify(validated, null, 2)}\n`);
  return validated;
}

/** Validate and upsert one ledger row atomically. */
export function saveLedgerRow(input: LedgerRowInput, filePath = ledgerFilePath()): LedgerRow {
  const row = LedgerRowSchema.parse(input);
  const rows = listLedgerRows(filePath);
  const idx = rows.findIndex((r) => r.id === row.id);
  if (idx >= 0) rows[idx] = row;
  else rows.push(row);
  writeAtomic(filePath, `${JSON.stringify(rows, null, 2)}\n`);
  return row;
}

/** Remove one ledger row by id. Returns the removed row or null if absent. */
export function deleteLedgerRow(id: string, filePath = ledgerFilePath()): LedgerRow | null {
  const rows = listLedgerRows(filePath);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const [removed] = rows.splice(idx, 1);
  writeAtomic(filePath, `${JSON.stringify(rows, null, 2)}\n`);
  return removed ?? null;
}

export function newLedgerId(): string {
  return `ldg_${randomBytes(4).toString("hex")}`;
}

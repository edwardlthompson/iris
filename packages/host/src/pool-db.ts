import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const READ_ONLY_SQL = /^\s*(?:SELECT|PRAGMA|EXPLAIN|WITH)\b/i;
const FORBIDDEN_SQL =
  /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX)\b/i;

function loadDatabaseSync(): typeof import("node:sqlite").DatabaseSync {
  // Keep the "node:" prefix non-literal so bundlers (tsup/esbuild) cannot strip it to "sqlite".
  const mod = "node:" + "sqlite";
  return (createRequire(import.meta.url)(mod) as typeof import("node:sqlite")).DatabaseSync;
}

export type DbQueryResult = {
  ok: boolean;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  truncated?: boolean;
  error?: string;
};

/** Inspect tables & columns of a local SQLite database strictly read-only using Node's built-in `node:sqlite` (A-065). */
export function inspectSqliteSchema(dbPath: string): {
  ok: boolean;
  tables?: Array<{ name: string; sql: string }>;
  error?: string;
} {
  const abs = resolve(dbPath);
  if (!existsSync(abs)) return { ok: false, error: `Database file not found: ${abs}` };
  try {
    const DatabaseSync = loadDatabaseSync();
    const db = new DatabaseSync(abs, { readOnly: true });
    try {
      const rows = db
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as Array<{ name: string; sql: string }>;
      return {
        ok: true,
        tables: rows.map((r) => ({ name: String(r.name), sql: String(r.sql || "") })),
      };
    } finally {
      db.close();
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Execute a bounded read-only SQL query against a local SQLite database (A-065). */
export function runReadOnlySqliteQuery(dbPath: string, sql: string, maxRows = 100): DbQueryResult {
  const q = String(sql || "").trim();
  if (!q || !READ_ONLY_SQL.test(q) || FORBIDDEN_SQL.test(q)) {
    return {
      ok: false,
      error: "Only read-only SELECT / WITH / PRAGMA / EXPLAIN queries are permitted.",
    };
  }
  const abs = resolve(dbPath);
  if (!existsSync(abs)) return { ok: false, error: `Database file not found: ${abs}` };
  const cap = Math.max(1, Math.min(500, Math.round(maxRows)));
  try {
    const DatabaseSync = loadDatabaseSync();
    const db = new DatabaseSync(abs, { readOnly: true });
    try {
      const rawRows = db.prepare(q).all() as Array<Record<string, unknown>>;
      const truncated = rawRows.length > cap;
      const rows = rawRows.slice(0, cap);
      const columns = rows[0] ? Object.keys(rows[0]) : [];
      return { ok: true, columns, rows, truncated };
    } finally {
      db.close();
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

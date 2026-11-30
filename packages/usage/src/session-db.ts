import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type CursorSessionCreds = {
  accessToken: string;
  refreshToken: string | null;
  email: string | null;
  /** Where the token came from (never the token itself). */
  source: "env" | "state.vscdb";
};

/** Platform path to Cursor's global state DB. */
export function cursorStateDbPath(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  if (env.CURSOR_STATE_VSCDB?.trim()) return env.CURSOR_STATE_VSCDB.trim();
  if (process.platform === "darwin") {
    return join(
      home,
      "Library",
      "Application Support",
      "Cursor",
      "User",
      "globalStorage",
      "state.vscdb",
    );
  }
  if (process.platform === "linux") {
    return join(home, ".config", "Cursor", "User", "globalStorage", "state.vscdb");
  }
  const appData = env.APPDATA?.trim() || join(home, "AppData", "Roaming");
  return join(appData, "Cursor", "User", "globalStorage", "state.vscdb");
}

function readItem(dbPath: string, key: string): string | null {
  if (!existsSync(dbPath)) return null;
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const row = db.prepare("SELECT value FROM ItemTable WHERE key = ?").get(key) as
        { value?: unknown } | undefined;
      return typeof row?.value === "string" && row.value ? row.value : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/**
 * Resolve a Cursor session access token. Prefers CURSOR_SESSION_TOKEN, else state.vscdb.
 * On Windows, decrypts `cursor-safe-storage:v1:` blobs via DPAPI. Tokens stay in memory only.
 */
export async function loadCursorSessionCreds(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): Promise<CursorSessionCreds | null> {
  const fromEnv = env.CURSOR_SESSION_TOKEN?.trim();
  if (fromEnv) {
    return {
      accessToken: fromEnv,
      refreshToken: env.CURSOR_REFRESH_TOKEN?.trim() || null,
      email: null,
      source: "env",
    };
  }
  const dbPath = cursorStateDbPath(env, home);
  const rawAccess = readItem(dbPath, "cursorAuth/accessToken");
  if (!rawAccess) return null;
  const { decryptCursorSafeStorage, isCursorSafeStorage } =
    await import("./windows-safe-storage.js");
  let accessToken = rawAccess;
  let refreshToken = readItem(dbPath, "cursorAuth/refreshToken");
  if (isCursorSafeStorage(rawAccess)) {
    const plain = await decryptCursorSafeStorage(rawAccess, dbPath);
    if (!plain) return null;
    accessToken = plain;
    if (refreshToken && isCursorSafeStorage(refreshToken)) {
      refreshToken = (await decryptCursorSafeStorage(refreshToken, dbPath)) ?? null;
    }
  }
  return {
    accessToken,
    refreshToken,
    email: readItem(dbPath, "cursorAuth/cachedEmail"),
    source: "state.vscdb",
  };
}

const AUTH0_CLIENT_ID = "KbZUR41cY7W6zRSdpSUJ7I7mLYBKOCmB";

/** Refresh a short-lived JWT in memory. Does not write back to state.vscdb. */
export async function refreshCursorAccessToken(
  refreshToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  const res = await fetchFn("https://api2.cursor.sh/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: AUTH0_CLIENT_ID,
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as {
    access_token?: string;
    shouldLogout?: boolean;
  } | null;
  if (!body || body.shouldLogout || !body.access_token) return null;
  return body.access_token;
}

function jwtExpMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(json) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Ensure the access token is usable; refresh in memory when near expiry. */
export async function resolveFreshAccessToken(
  creds: CursorSessionCreds,
  now = Date.now(),
  fetchFn: typeof fetch = fetch,
): Promise<{ token: string; source: string } | null> {
  const exp = jwtExpMs(creds.accessToken);
  const stale = exp !== null && exp < now + 60_000;
  if (!stale) return { token: creds.accessToken, source: creds.source };
  if (!creds.refreshToken) return { token: creds.accessToken, source: creds.source };
  const next = await refreshCursorAccessToken(creds.refreshToken, fetchFn);
  if (!next) return { token: creds.accessToken, source: creds.source };
  return { token: next, source: `${creds.source}+refresh` };
}

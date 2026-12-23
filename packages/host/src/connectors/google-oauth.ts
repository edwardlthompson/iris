/**
 * Google OAuth refresh-token exchange, 401 retry wrapper, Gmail body/draft & Drive read/search (B-010, #134).
 * Zero secrets are ever logged or included in error messages.
 */
export type GoogleFetch = typeof fetch;

export async function refreshGoogleAccessToken(opts: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchFn?: GoogleFetch;
}): Promise<{ accessToken: string; expiresInSec: number }> {
  const res = await (opts.fetchFn ?? fetch)("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      refresh_token: opts.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });
  if (!res.ok) throw new Error(`Google OAuth refresh failed: HTTP ${res.status}`);
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("Google OAuth refresh returned no access_token");
  return { accessToken: data.access_token, expiresInSec: data.expires_in ?? 3600 };
}

export async function withGoogleTokenRefresh<T>(
  accessToken: string,
  refreshFn: (() => Promise<string>) | null,
  run: (token: string) => Promise<T>,
): Promise<T> {
  try {
    return await run(accessToken);
  } catch (err) {
    if (refreshFn && /HTTP 401\b/.test(String(err))) {
      const fresh = await refreshFn();
      return run(fresh);
    }
    throw err;
  }
}

export async function gmailGetMessageBody(
  token: string,
  messageId: string,
  fetchFn: GoogleFetch = fetch,
): Promise<{ id: string; subject: string; from: string; body: string }> {
  const res = await fetchFn(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw new Error(`Gmail body read failed: HTTP ${res.status}`);
  const data = (await res.json()) as {
    id?: string;
    snippet?: string;
    payload?: {
      headers?: Array<{ name?: string; value?: string }>;
      body?: { data?: string };
      parts?: Array<{ mimeType?: string; body?: { data?: string } }>;
    };
  };
  const hdr = (name: string) =>
    data.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
  const rawB64 =
    data.payload?.body?.data ||
    data.payload?.parts?.find((p) => p.mimeType === "text/plain")?.body?.data ||
    "";
  const body = rawB64
    ? Buffer.from(rawB64.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")
    : (data.snippet ?? "");
  return { id: data.id ?? messageId, subject: hdr("Subject"), from: hdr("From"), body };
}

export async function gmailCreateDraft(
  token: string,
  opts: { to: string; subject: string; body: string },
  fetchFn: GoogleFetch = fetch,
): Promise<{ id: string }> {
  const rfc822 = `To: ${opts.to}\r\nSubject: ${opts.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${opts.body}`;
  const raw = Buffer.from(rfc822, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const res = await fetchFn("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { raw } }),
  });
  if (!res.ok) throw new Error(`Gmail draft failed: HTTP ${res.status}`);
  const json = (await res.json()) as { id?: string };
  return { id: json.id ?? "" };
}

export async function driveSearchFiles(
  token: string,
  query: string,
  limit = 15,
  fetchFn: GoogleFetch = fetch,
): Promise<Array<{ id: string; name: string; mimeType: string }>> {
  const safeQ = query.replace(/'/g, "\\'");
  const q = new URLSearchParams({
    q: `name contains '${safeQ}' and trashed = false`,
    pageSize: String(Math.max(1, Math.min(50, limit))),
    fields: "files(id,name,mimeType)",
  });
  const res = await fetchFn(`https://www.googleapis.com/drive/v3/files?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Google Drive search failed: HTTP ${res.status}`);
  const json = (await res.json()) as {
    files?: Array<{ id?: string; name?: string; mimeType?: string }>;
  };
  return (json.files ?? [])
    .filter((f) => Boolean(f.id && f.name))
    .map((f) => ({ id: f.id!, name: f.name!, mimeType: f.mimeType ?? "application/octet-stream" }));
}

export async function driveReadFileText(
  token: string,
  fileId: string,
  mimeType: string,
  fetchFn: GoogleFetch = fetch,
): Promise<string> {
  const isGoogleDoc = mimeType.startsWith("application/vnd.google-apps.");
  const url = isGoogleDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/plain`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Google Drive read failed: HTTP ${res.status}`);
  return (await res.text()).slice(0, 64_000);
}

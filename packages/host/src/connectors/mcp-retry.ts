/**
 * Retry with exponential backoff and automatic OAuth token refresh hook for HTTP MCP calls (INSP-32).
 */
export async function fetchMcpWithRetry(
  url: string,
  init: RequestInit,
  opts?: {
    maxRetries?: number;
    baseDelayMs?: number;
    refreshToken?: () => Promise<string | null>;
    fetchFn?: typeof fetch;
  },
): Promise<Response> {
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  const maxRetries = Math.max(0, opts?.maxRetries ?? 2);
  const baseDelayMs = Math.max(10, opts?.baseDelayMs ?? 200);
  let refreshed = false;
  let headers = new Headers(init.headers);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const res = await fetchFn(url, { ...init, headers });
    if (res.status === 401 && !refreshed && opts?.refreshToken) {
      refreshed = true;
      const nextToken = await opts.refreshToken();
      if (nextToken) {
        headers = new Headers(headers);
        headers.set("authorization", `Bearer ${nextToken}`);
        continue;
      }
    }
    if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, baseDelayMs * Math.pow(2, attempt)));
      continue;
    }
    return res;
  }
  return fetchFn(url, { ...init, headers });
}

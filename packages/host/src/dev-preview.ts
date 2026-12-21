/**
 * Live Localhost Preview proxy (P8): probes and fetches ONLY allowlisted loopback dev-server ports
 * (`127.0.0.1`) over the authenticated Iris control channel so phone users can preview UI changes safely.
 */

export const ALLOWED_DEV_PORTS = [
  3000, 3001, 4000, 4173, 4200, 5173, 5174, 8000, 8080, 8081, 8787,
] as const;

export type DevPortStatus = {
  port: number;
  live: boolean;
  title: string;
};

export type DevPreviewResult = {
  ok: boolean;
  port: number;
  path: string;
  status: number;
  html: string;
  error?: string;
};

export function isAllowedDevPort(port: number): boolean {
  return (ALLOWED_DEV_PORTS as readonly number[]).includes(Number(port));
}

export function sanitizePreviewPath(raw = "/"): string {
  const s = String(raw || "/").trim();
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || s.includes("..")) return "/";
  return s.slice(0, 200);
}

function extractTitle(html: string, port: number): string {
  const m = /<title[^>]*>([^<]{1,60})<\/title>/i.exec(html);
  return m?.[1]?.trim() || `localhost:${port}`;
}

/** Check which allowlisted localhost dev ports are currently serving HTTP on 127.0.0.1. */
export async function probeDevPorts(
  ports: readonly number[] = ALLOWED_DEV_PORTS,
): Promise<DevPortStatus[]> {
  return Promise.all(
    ports.filter(isAllowedDevPort).map(async (port): Promise<DevPortStatus> => {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/`, {
          signal: AbortSignal.timeout(900),
          redirect: "manual",
        });
        const body = res.ok ? (await res.text()).slice(0, 4096) : "";
        return { port, live: res.status > 0 && res.status < 500, title: extractTitle(body, port) };
      } catch {
        return { port, live: false, title: `localhost:${port}` };
      }
    }),
  );
}

/** Fetch an allowlisted loopback dev-server page (capped at 250 KB) for the phone's sandboxed preview pane. */
export async function fetchDevPreview(
  port: number,
  rawPath = "/",
  baseHost = "127.0.0.1",
): Promise<DevPreviewResult> {
  const p = Number(port);
  const path = sanitizePreviewPath(rawPath);
  if (!isAllowedDevPort(p)) {
    return {
      ok: false,
      port: p,
      path,
      status: 403,
      html: "",
      error: `Port ${p} is not in the dev preview allowlist.`,
    };
  }
  try {
    const res = await fetch(`http://127.0.0.1:${p}${path}`, {
      signal: AbortSignal.timeout(4000),
      headers: { Accept: "text/html,application/xhtml+xml,text/plain;q=0.9" },
    });
    const text = (await res.text()).slice(0, 250_000);
    const safeHost = /^[a-z0-9.:[\]-]+$/i.test(baseHost) ? baseHost : "127.0.0.1";
    const baseTag = `<base href="http://${safeHost}:${p}/">`;
    const html = /<head[^>]*>/i.test(text)
      ? text.replace(/<head[^>]*>/i, (m) => `${m}${baseTag}`)
      : `${baseTag}${text}`;
    return { ok: res.ok, port: p, path, status: res.status, html };
  } catch (err) {
    return {
      ok: false,
      port: p,
      path,
      status: 0,
      html: "",
      error: `localhost:${p} is not responding (${err instanceof Error ? err.message : "offline"}).`,
    };
  }
}

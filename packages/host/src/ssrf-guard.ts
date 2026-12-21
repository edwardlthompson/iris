import { lookup } from "node:dns/promises";

const PRIVATE_HOST_RE =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1?\]|\[fc[0-9a-f]{2}:|\[fd[0-9a-f]{2}:|\[fe[89ab][0-9a-f]:|\[::ffff:)/i;

/** Return true if a bare IPv4/IPv6 address belongs to a private, loopback, link-local, or CGNAT range (D-014, X-021). */
export function isPrivateIp(addr: string): boolean {
  const clean = String(addr || "")
    .toLowerCase()
    .trim()
    .replace(/^\[|\]$/g, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(clean);
  const ip = mapped ? mapped[1]! : clean;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  return (
    ip === "::" ||
    ip === "::1" ||
    ip.startsWith("fc") ||
    ip.startsWith("fd") ||
    ip.startsWith("fe80") ||
    ip.startsWith("::ffff:")
  );
}

/** Validate a URL syntactically as a public http(s) URL (D-014, X-021). */
export function checkPublicUrl(raw: string): URL | null {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    if (PRIVATE_HOST_RE.test(u.hostname) || isPrivateIp(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

/** Validate a URL including DNS resolution pinning against rebinding into private/metadata IPs (D-014, X-021). */
export async function assertSafePublicUrlWithDns(
  raw: string,
  lookupFn: typeof lookup = lookup,
): Promise<{ ok: true; url: URL; addresses: string[] } | { ok: false; error: string }> {
  const url = checkPublicUrl(raw);
  if (!url) return { ok: false, error: "Rejected: URL must be a public http(s) address." };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return isPrivateIp(host)
      ? { ok: false, error: "Rejected: private IP address." }
      : { ok: true, url, addresses: [host] };
  }
  try {
    const resolved = await lookupFn(host, { all: true });
    const addrs = resolved.map((r) => r.address);
    if (!addrs.length) return { ok: false, error: "Rejected: DNS returned no addresses." };
    for (const a of addrs) {
      if (isPrivateIp(a)) {
        return { ok: false, error: `Rejected: host resolved to private IP (${a}).` };
      }
    }
    return { ok: true, url, addresses: addrs };
  } catch (err) {
    return {
      ok: false,
      error: `Rejected: DNS lookup failed (${err instanceof Error ? err.message : String(err)}).`,
    };
  }
}

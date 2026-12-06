import { checkWatchUrl } from "../triggers/watch-page.js";

/** A host name with at least one dot, such as example.com or docs.example.org. */
const HOST_NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/**
 * Reads a bot's domain allowlist: host names, one per line or separated by commas. A leading "*." is dropped, since an
 * entry already covers its subdomains. Anything that is not a bare host name is returned in `rejected`, as written.
 */
export function parseDomainAllowlist(text: string): { domains: string[]; rejected: string[] } {
  const domains = new Set<string>();
  const rejected: string[] = [];
  for (const raw of text.split(/[\n,]+/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const entry = trimmed.toLowerCase().replace(/^\*\./, "");
    const tld = entry.split(".").pop() ?? "";
    if (HOST_NAME.test(entry) && /[a-z]/.test(tld)) domains.add(entry);
    else rejected.push(trimmed);
  }
  return { domains: [...domains], rejected };
}

/** True when the host is on the allowlist. An entry covers the host itself and every subdomain of it. */
export function hostAllowed(host: string, domains: readonly string[]): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  return domains.some((d) => name === d || name.endsWith(`.${d}`));
}

/**
 * Why a page may not be opened, or null when it may. It must be a public http or https address, which the watched-page
 * rules check, and its host must be on the bot's allowlist.
 */
export function browseRefusal(raw: string, domains: readonly string[]): string | null {
  const refused = checkWatchUrl(raw);
  if (refused) return refused;
  const host = new URL(raw).hostname;
  return hostAllowed(host, domains) ? null : `${host} is not on this bot's domain allowlist.`;
}

/** Whether a page may load a request: a data URL, or an address that passes browseRefusal. Every other host is blocked. */
export function requestAllowed(url: string, domains: readonly string[]): boolean {
  if (url.startsWith("data:")) return true;
  return browseRefusal(url, domains) === null;
}

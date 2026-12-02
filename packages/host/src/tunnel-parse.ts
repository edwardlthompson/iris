/**
 * Reads cloudflared's output for a quick tunnel (Sprint 26, row 20): the tunnel's address, and a refused
 * provisioning request. Pure: no process and no clock.
 */

/** The address cloudflared prints once a quick tunnel is up: https://<name>.trycloudflare.com */
const QUICK_ADDRESS = /https:\/\/([a-z0-9][a-z0-9-]*)\.trycloudflare\.com\b/i;

/** cloudflared's message when Cloudflare refuses to create a new quick tunnel right now. */
const RATE_LIMITED = /\bstatus 429\b/i;

/** The WebSocket address (wss://) of the quick tunnel named on this output line, or null when the line names none. */
export function parseQuickTunnelUrl(line: string): string | null {
  const match = QUICK_ADDRESS.exec(line);
  return match ? `wss://${match[1]!.toLowerCase()}.trycloudflare.com` : null;
}

/** True when this line reports that Cloudflare refused the provisioning request with HTTP 429. */
export function isRateLimited(line: string): boolean {
  return RATE_LIMITED.test(line);
}

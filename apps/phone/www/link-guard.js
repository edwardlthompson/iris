/**
 * A loopback address in agent output points at the PC that ran the agent, not at this phone, so it is shown as text
 * and never as a link (Antigravity CLI 1.6.1 blocks the same over Remote Control).
 */
const LOOPBACK_URL = /^https?:\/\/(localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\])(?=[:/?#]|$)/i;

export function isLoopbackUrl(url) {
  return LOOPBACK_URL.test(String(url ?? "").trim());
}

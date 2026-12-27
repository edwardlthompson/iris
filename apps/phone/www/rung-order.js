/**
 * Which rungs the phone tries, and in what order. Pure: no DOM, storage or native calls.
 * LAN first (the private, cheap path), then the tunnels (Cloudflare, then a custom one), then loopback.
 */

/** Rung names a host may send for a tunnel. "tunnel" is the name older hosts used. */
const TUNNEL_RANK = new Map([
  ["cf-tunnel", 0],
  ["tunnel", 1],
  ["custom-tunnel", 2],
]);

export function isLoopbackRung(rung) {
  return String(rung?.ws || "").includes("127.0.0.1");
}

export function isTunnelRung(rung) {
  return TUNNEL_RANK.has(rung?.rung) || String(rung?.ws || "").startsWith("wss://");
}

function tunnelRank(rung) {
  return TUNNEL_RANK.get(rung?.rung) ?? 3;
}

/**
 * The order to try rungs in. `loopback: false` leaves 127.0.0.1 out, for a walk that must not depend on the USB cable.
 * 172.31.* (the WSL and Docker bridge) is never used.
 */
export function rungOrder(rungs, { loopback = true } = {}) {
  const usable = (rungs || []).filter((r) => r?.ws && !String(r.ws).includes("172.31."));
  const lan = usable.filter((r) => !isLoopbackRung(r) && !isTunnelRung(r));
  const tunnel = usable
    .filter((r) => !isLoopbackRung(r) && isTunnelRung(r))
    .sort((a, b) => tunnelRank(a) - tunnelRank(b));
  const local = loopback ? usable.filter(isLoopbackRung) : [];
  return [...lan, ...tunnel, ...local];
}

/**
 * How long one rung may take to answer before the walk moves on. A LAN host answers at once on the home network, so a LAN
 * rung that is silent for a few seconds is out of reach (off the home network, every saved LAN address stays silent). A
 * tunnel is slower to answer, so it keeps the longer wait. Dec 2026: at 8 s each, the dead LAN addresses delayed the tunnel.
 */
export const LAN_RUNG_WAIT_MS = 4000;
export const TUNNEL_RUNG_WAIT_MS = 8000;

export function rungTimeoutMs(rung) {
  return isTunnelRung(rung) ? TUNNEL_RUNG_WAIT_MS : LAN_RUNG_WAIT_MS;
}

/** The label for the path a socket takes. */
export function rungLabel(rung) {
  if (isLoopbackRung(rung)) return "adb";
  if (isTunnelRung(rung)) return "tunnel";
  return rung?.rung || "lan";
}

/**
 * The order a reconnect walk tries the rungs in: the rung that worked last comes first, and the rest
 * follow in their usual order, wrapping around. A last rung the host no longer offers changes nothing,
 * and entries without an address are dropped.
 */
export function walkFromLastGood(order, lastGoodWs) {
  const list = (order || []).filter((r) => r?.ws);
  const at = list.findIndex((r) => String(r.ws) === String(lastGoodWs || ""));
  if (at <= 0) return list;
  return [...list.slice(at), ...list.slice(0, at)];
}

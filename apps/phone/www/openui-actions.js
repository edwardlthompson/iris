/**
 * OpenUI action dispatcher (S87-20).
 * Maps OpenUI button/form verbs to existing host WebSocket and UI routes and enforces identical refusals.
 */
export const OPENUI_ACTION_VERBS = [
  "approve",
  "deny",
  "run_routine",
  "save_ledger",
  "raise_cap",
  "open_thread",
  "open_bot_settings",
];

/**
 * Dispatch one OpenUI Button/Form verb through `send(msg)`.
 * Returns `{ ok: true, route }` or `{ ok: false, reason }` (never throws).
 */
export function dispatchOpenUIAction(verb, payload = {}, { send } = {}) {
  const v = String(verb || "").trim().toLowerCase();
  const id = String(payload?.targetId ?? payload?.id ?? "").trim();

  if (!OPENUI_ACTION_VERBS.includes(v)) {
    return { ok: false, reason: `Refused: unknown OpenUI verb "${verb}".` };
  }
  if (v === "approve" || v === "deny") {
    if (!id) return { ok: false, reason: "Refused: missing approval id." };
    const msg = { type: "approval_reply", id, decision: v === "approve" ? "Allow" : "Deny" };
    send?.(msg);
    return { ok: true, route: msg.type, msg };
  }
  if (v === "run_routine") {
    if (!id) return { ok: false, reason: "Refused: missing routine id." };
    const msg = { type: "routine_run_now", id };
    send?.(msg);
    return { ok: true, route: msg.type, msg };
  }
  if (v === "save_ledger") {
    const row = payload?.row ?? payload;
    if (row?.status === "active") {
      return {
        ok: false,
        reason: "Refused: PM cannot activate a ledger row directly; save it as proposed for owner approval.",
      };
    }
    const msg = { type: "ledger_save", row };
    send?.(msg);
    return { ok: true, route: msg.type, msg };
  }
  if (v === "raise_cap") {
    const cap = Number(payload?.monthlyCapUsd ?? payload?.capUsd);
    if (!id) return { ok: false, reason: "Refused: missing bot id." };
    if (!Number.isFinite(cap) || cap <= 0) {
      return { ok: false, reason: "Refused: monthly spend cap must be a positive USD amount." };
    }
    const msg = { type: "bot_save_bundle", bot: { id, monthlyCapUsd: cap }, schedule: null };
    send?.(msg);
    return { ok: true, route: msg.type, msg };
  }
  if (v === "open_bot_settings") {
    if (!id) return { ok: false, reason: "Refused: missing bot id." };
    const field = String(payload?.field ?? "").trim();
    const msg = { type: "open_bot_settings", id, ...(field ? { field } : {}) };
    send?.(msg);
    return { ok: true, route: msg.type, msg };
  }
  // open_thread
  if (!id) return { ok: false, reason: "Refused: missing thread/bot id." };
  const msg = { type: "bot_thread", id };
  send?.(msg);
  return { ok: true, route: msg.type, msg };
}

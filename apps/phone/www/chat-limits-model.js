/** Shared keys, validation, and DOM updates for Coding Chat turn cap and per-turn budget. */

export const CHAT_TURN_CAP_KEY = "iris.chatTurnCap";
export const PER_TURN_BUDGET_KEY = "iris.perTurnBudget";

export const TURN_CAP_MIN = 5;
export const TURN_CAP_MAX = 100;
export const TURN_CAP_STEP = 5;
export const DEFAULT_TURN_CAP = "20";

export const PER_TURN_BUDGET_OPTIONS = Object.freeze([
  "0",
  "0.25",
  "0.50",
  "1.00",
  "2.00",
  "5.00",
  "10.00",
]);
export const DEFAULT_PER_TURN_BUDGET = "5.00";

/** Normalizes a turn-cap value into a stepped integer string in [5, 100], or null if invalid. */
export function normalizeChatTurnCap(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(TURN_CAP_MAX, Math.max(TURN_CAP_MIN, n));
  const stepped = Math.round(clamped / TURN_CAP_STEP) * TURN_CAP_STEP;
  return String(Math.min(TURN_CAP_MAX, Math.max(TURN_CAP_MIN, stepped)));
}

/** Normalizes a per-turn budget value to one of the select options, or null if invalid. */
export function normalizePerTurnBudget(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const s = String(raw).trim();
  if (PER_TURN_BUDGET_OPTIONS.includes(s)) return s;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n === 0) return "0";
  const formatted = n.toFixed(2);
  return PER_TURN_BUDGET_OPTIONS.includes(formatted) ? formatted : null;
}

/** Updates the Coding Setup turn-cap slider/label and per-turn budget select when present. */
export function applyChatLimitsDom(doc, { turnCap, perTurnBudget } = {}) {
  if (!doc?.getElementById) return;
  if (turnCap !== null && turnCap !== undefined) {
    const slider = doc.getElementById("turnCapSlider");
    const label = doc.getElementById("turnCapValue");
    if (slider) slider.value = turnCap;
    if (label) label.textContent = `${turnCap} turns`;
  }
  if (perTurnBudget !== null && perTurnBudget !== undefined) {
    const sel = doc.getElementById("perTurnBudgetSelect");
    if (sel) sel.value = perTurnBudget;
  }
}

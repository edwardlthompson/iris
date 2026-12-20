/**
 * The dial an Antigravity usage figure gets on the phone and desktop, or null for a figure that gets none.
 * Claude and GPT share one quota group in Antigravity, so one dial reads "Claude/GPT" for both.
 */
export function agDialLabel(p) {
  const name = `${p?.id ?? ""} ${p?.name ?? ""}`;
  if (/gemini/i.test(name)) return "Gemini";
  if (/claude|gpt/i.test(name)) return "Claude/GPT";
  return null;
}

/** The first Antigravity CLI whose usage indicators (model quota and quota reset) Iris shows on the dial. */
export const AG_DIAL_INDICATORS_MIN = "1.5.28";

/** True when the first x.y.z in `version` is at least `min`. A missing or unreadable version is not at least anything. */
export function agCliAtLeast(version, min = AG_DIAL_INDICATORS_MIN) {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ""));
  if (!found) return false;
  const have = [Number(found[1]), Number(found[2]), Number(found[3])];
  const need = min.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== (need[i] ?? 0)) return have[i] > (need[i] ?? 0);
  }
  return true;
}

const percent = (v) => {
  if (v == null || !Number.isFinite(Number(v))) return null;
  return Math.max(0, Math.min(100, Math.round(Number(v))));
};

/**
 * The usage lines the dial shows for one Antigravity figure: quota left in each window, when each resets, and the
 * context window the last turn left in use. Only a figure read from Antigravity CLI 1.5.28 or newer gets them; an
 * older CLI or an unknown one gets none. The context share is for the last turn, not the chat on screen.
 */
export function agDialIndicators(p) {
  if (!agCliAtLeast(p?.cliVersion)) return [];
  const lines = [];
  const h5 = percent(p.h5Left);
  const week = percent(p.d7Left);
  if (h5 != null) lines.push(`Quota 5h: ${h5}% left`);
  if (week != null) lines.push(`Quota week: ${week}% left`);
  if (p.reset5h) lines.push(`5h resets in ${p.reset5h}`);
  if (p.reset7d) lines.push(`Week resets in ${p.reset7d}`);
  const context = percent(p.contextPct);
  if (context != null) lines.push(`Context: ${context}% used (last turn)`);
  return lines;
}

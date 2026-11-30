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

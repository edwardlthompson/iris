/** "Run on a stronger model": the button under the last reply, and the message it sends (B-7). */

/** Index of the reply that gets the button: the last item, when it is a reply and no run is going. */
export function escalateTargetIndex(items, busy) {
  if (busy || !Array.isArray(items) || !items.length) return -1;
  const last = items.length - 1;
  const k = items[last]?.k;
  if (k === "human" || k === "tool") return -1;
  return items.slice(0, last).some((it) => it?.k === "human") ? last : -1;
}

export function escalateButtonHtml() {
  return '<button type="button" class="escalateBtn" data-escalate>Run on a stronger model</button>';
}

/** The host re-runs its own copy of the last prompt, so no text goes with it. */
export function escalatePayload(preset, leg) {
  return { type: "prompt", text: "", escalate: true, preset, leg };
}

/**
 * The Live view's filter: which kinds of item each category shows, plus independent notification channels (OD-6).
 * Pure (no DOM, no storage), so the rules and the panel's markup can be tested in node.
 */
import { esc } from "./live-feed-blocks.js";

export const FILTER_VERSION = 2;

export const CATEGORIES = [
  { key: "lifecycle", label: "Turn start / end" },
  { key: "routing", label: "Model & Stage 1" },
  { key: "thinking", label: "Thinking" },
  { key: "prompts", label: "Prompts and summaries" },
  { key: "actions", label: "Actions" },
  { key: "changes", label: "Code changes" },
  { key: "errors", label: "Errors & retries" },
  { key: "receipts", label: "Checks & proof" },
  { key: "others", label: "Others" },
];

const NEW_IN_V2 = ["lifecycle", "routing", "errors", "receipts"];
const KEYS = CATEGORIES.map((c) => c.key);

export const NOTIFY_CHANNELS = [
  { key: "turn_start", label: "Turn start", defaultOn: false },
  { key: "turn_end", label: "Turn complete", defaultOn: true },
  { key: "routing_stage1", label: "Model & Stage 1 pick", defaultOn: false },
  { key: "routing_failover", label: "Failover & quota hold", defaultOn: true },
  { key: "errors", label: "Errors & failed checks", defaultOn: true },
  { key: "approvals", label: "Approvals & questions", defaultOn: true },
];

const CHANNEL_KEYS = NOTIFY_CHANNELS.map((c) => c.key);
export const DEFAULT_NOTIFY_CHANNELS = Object.freeze(
  Object.fromEntries(NOTIFY_CHANNELS.map((c) => [c.key, c.defaultOn])),
);

const ROUTING_NOTE_RE =
  /\b(?:Stage\s*1|escalat(?:ed|ing)|tier\)|Next:|Failover|held until|quota|limit|switching model|Starting\s+[A-Z])\b/i;
const ERROR_NOTE_RE = /\b(?:failed|error|refused|timed? out|crash(?:ed)?|aborted)\b/i;
const RECEIPT_NOTE_RE = /\b(?:proof receipt|verified|all checks green|smoke passed)\b/i;

/** The category of one stream item. Every kind belongs to exactly one; a kind not listed is "others". */
export function categoryOf(item) {
  switch (item?.kind) {
    case "turn":
    case "start":
    case "end":
      return "lifecycle";
    case "thought":
      return item.part === "thinking" ? "thinking" : "prompts";
    case "tool":
      return "actions";
    case "result":
      return item.ok === false ? "errors" : "actions";
    case "edit":
      return "changes";
    case "prompt":
    case "sent":
      return "prompts";
    case "error":
      return "errors";
    case "proof_receipt":
      return "receipts";
    case "note": {
      const tag = String(item.tag || "").toLowerCase();
      if (tag === "stage1" || tag === "routing" || tag === "failover") return "routing";
      if (tag === "error") return "errors";
      if (tag === "receipt") return "receipts";
      const text = String(item.text || "");
      if (ROUTING_NOTE_RE.test(text)) return "routing";
      if (ERROR_NOTE_RE.test(text)) return "errors";
      if (RECEIPT_NOTE_RE.test(text)) return "receipts";
      return "others";
    }
    default:
      return "others";
  }
}

/**
 * The categories a saved choice shows. Nothing saved, or a value that cannot be read, shows all of them.
 * Migrates legacy raw arrays (v1) by turning newly added v2 categories ON so upgrades never silently hide them.
 */
export function readFilter(raw) {
  let saved;
  try {
    saved = JSON.parse(String(raw ?? "null"));
  } catch {
    return [...KEYS];
  }
  if (saved && typeof saved === "object" && !Array.isArray(saved) && Array.isArray(saved.enabled)) {
    const valid = saved.enabled.filter((key) => KEYS.includes(key));
    return Number(saved.v) >= FILTER_VERSION ? valid : [...new Set([...valid, ...NEW_IN_V2])];
  }
  if (!Array.isArray(saved)) return [...KEYS];
  if (saved.length === 0) return [];
  const valid = saved.filter((key) => KEYS.includes(key));
  return [...new Set([...valid, ...NEW_IN_V2])];
}

export function serializeFilter(enabled) {
  const valid = Array.isArray(enabled) ? enabled.filter((key) => KEYS.includes(key)) : [...KEYS];
  return JSON.stringify({ v: FILTER_VERSION, enabled: valid });
}

/** Reads saved notification channel booleans, filling missing keys from OD-6 defaults. */
export function readNotifyChannels(raw) {
  const out = { ...DEFAULT_NOTIFY_CHANNELS };
  let parsed = null;
  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;
  for (const key of CHANNEL_KEYS) {
    if (typeof parsed[key] === "boolean") out[key] = parsed[key];
  }
  return out;
}

export function serializeNotifyChannels(channels) {
  const out = { ...DEFAULT_NOTIFY_CHANNELS };
  if (channels && typeof channels === "object") {
    for (const key of CHANNEL_KEYS) {
      if (typeof channels[key] === "boolean") out[key] = channels[key];
    }
  }
  return JSON.stringify(out);
}

/** True when at least one category is off. */
export function filterActive(enabled) {
  return enabled.length < KEYS.length;
}

/** Shared accessible switch-row HTML used inside the Live view drawer. */
function switchRow(attr, label, on, extraAttrs = "") {
  return (
    `<label class="leFilterRow uxSwitchLabel"${extraAttrs}>` +
    `<span class="leFilterName">${esc(label)}</span>` +
    `<input type="checkbox" class="uxSwitchInput" role="switch" ${attr}${on ? " checked" : ""}>` +
    `<span class="uxSwitchTrack" aria-hidden="true"></span></label>`
  );
}

/** The panel's category controls: Select all and Select none, then one switch per category. */
export function filterPanelHtml(enabled) {
  const rows = CATEGORIES.map((c) =>
    switchRow(`data-le-cat="${c.key}"`, c.label, enabled.includes(c.key), ` data-cat="${c.key}"`),
  ).join("");
  return (
    `<details class="leSection" open><summary class="leSectionHead">Visible categories</summary>` +
    `<div class="leFilterTop">` +
    `<button type="button" class="leFilterLink" data-le-filter-all>Select all</button>` +
    `<button type="button" class="leFilterLink" data-le-filter-none>Select none</button></div>` +
    `${rows}</details>`
  );
}

/** Collapsible notification channels section rendered inside the Live view drawer and Settings. */
export function notifyChannelPanelHtml(channels = DEFAULT_NOTIFY_CHANNELS, { open = false } = {}) {
  const state = readNotifyChannels(channels);
  const rows = NOTIFY_CHANNELS.map((c) =>
    switchRow(`data-le-notify="${c.key}"`, c.label, Boolean(state[c.key]), ` data-notify="${c.key}"`),
  ).join("");
  return (
    `<details class="leSection"${open ? " open" : ""}><summary class="leSectionHead">Notification channels</summary>` +
    `${rows}</details>`
  );
}

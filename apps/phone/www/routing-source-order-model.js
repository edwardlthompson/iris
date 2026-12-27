// Manual source ordering for routing (S90-07..S90-14), pure logic with no DOM lookups.
// Mirrors packages/host/src/route-source.ts vocabulary exactly.

export const LEG_ORDER_KEY = "iris.legOrder";
export const LEG_ORDER_AUTO_KEY = "iris.legOrderAuto";

const POOL_LEG_IDS = new Set(["venice", "pool", "litellm"]);

/** Maps a routing source id to the leg id shown in the Legs sheet. */
export function sourceIdToLegId(sourceId) {
  if (sourceId === "pool") return "venice";
  if (sourceId === "vendor:muse") return "muse";
  if (typeof sourceId === "string" && sourceId.startsWith("vendor:")) return "venice";
  if (typeof sourceId === "string" && sourceId.startsWith("leg:")) return sourceId.slice(4);
  return "";
}

/** True when a leg is connected/enabled and not disconnected, matching legs-idle-model.js legIsOn. */
function isLegConnected(leg) {
  return Boolean(leg && !leg.disconnected && (leg.connected || leg.enabled));
}

/**
 * Filters `order` to sources whose backing leg is connected in the Legs sheet (S91-01).
 * When `legs` is empty or omitted (not loaded yet), keeps `order` unchanged so the list never flashes empty.
 */
export function visibleSourceOrder(order, legs) {
  const list = cleanSourceOrder(order);
  if (!Array.isArray(legs) || legs.length === 0) return list;
  const liveLegIds = new Set(legs.filter(isLegConnected).map((l) => l.id));
  const poolLive = [...POOL_LEG_IDS].some((id) => liveLegIds.has(id));
  return list.filter((srcId) => {
    const legId = sourceIdToLegId(srcId);
    if (!legId) return true;
    if (legId === "venice") return poolLive;
    return liveLegIds.has(legId);
  });
}

/** Swaps a visible source with its adjacent visible neighbor, keeping hidden disconnected legs in place. */
export function moveVisibleSource(order, id, delta, legs) {
  const full = cleanSourceOrder(order);
  const vis = visibleSourceOrder(full, legs);
  const vIdx = vis.indexOf(id);
  const vTarget = vIdx + delta;
  if (vIdx < 0 || vTarget < 0 || vTarget >= vis.length) return full;
  const otherId = vis[vTarget];
  const a = full.indexOf(id);
  const b = full.indexOf(otherId);
  if (a < 0 || b < 0) return full;
  const next = [...full];
  next[a] = otherId;
  next[b] = id;
  return next;
}

/** Moves `fromId` to `toId`'s slot inside the full order while keeping hidden legs untouched. */
export function reorderVisibleSourceDrop(order, fromId, toId) {
  return reorderSourceDrop(order, fromId, toId);
}

export const SOURCE_LABELS = Object.freeze({
  "leg:claude": "Claude Code",
  "leg:cursor": "Cursor",
  "leg:antigravity": "Antigravity",
  "leg:grok": "Grok Build",
  "leg:codex": "OpenAI Codex",
  "vendor:google": "Google (pool)",
  "vendor:openai": "OpenAI (pool)",
  "vendor:anthropic": "Anthropic (pool)",
  "vendor:deepseek": "DeepSeek (pool)",
  "vendor:alibaba": "Alibaba / Qwen (pool)",
  "vendor:minimax": "MiniMax (pool)",
  "vendor:moonshot": "Moonshot / Kimi (pool)",
  "vendor:xai": "xAI / Grok (pool)",
  "vendor:muse": "Muse / Llama (pool)",
  pool: "Pool (other vendors)",
  "leg:ollama": "Local (Ollama)",
  "leg:llamacpp": "llama.cpp (local)",
});

export const KNOWN_SOURCE_IDS = Object.freeze(Object.keys(SOURCE_LABELS));
const KNOWN_SET = new Set(KNOWN_SOURCE_IDS);

export const DEFAULT_SOURCE_ORDER = Object.freeze([
  "leg:claude",
  "leg:cursor",
  "leg:antigravity",
  "leg:grok",
  "leg:codex",
  "pool",
  "leg:ollama",
]);

const VENDOR_PATTERNS = [
  ["vendor:google", /(?:^|\/|\b)(?:google|gemini|gemma)(?:$|[-_./:\s0-9])/i],
  ["vendor:openai", /(?:^|\/|\b)(?:openai|gpt|o[134])(?:$|[-_./:\s0-9])/i],
  ["vendor:anthropic", /(?:^|\/|\b)(?:anthropic|claude)(?:$|[-_./:\s0-9])/i],
  ["vendor:deepseek", /(?:^|\/|\b)deepseek(?:$|[-_./:\s0-9])/i],
  ["vendor:alibaba", /(?:^|\/|\b)(?:alibaba|qwen|qwq)(?:$|[-_./:\s0-9])/i],
  ["vendor:minimax", /(?:^|\/|\b)minimax(?:$|[-_./:\s0-9])/i],
  ["vendor:moonshot", /(?:^|\/|\b)(?:moonshot|kimi)(?:$|[-_./:\s0-9])/i],
  ["vendor:xai", /(?:^|\/|\b)(?:xai|x-ai|grok)(?:$|[-_./:\s0-9])/i],
  ["vendor:muse", /(?:^|\/|\b)(?:muse|meta|llama)(?:$|[-_./:\s0-9])/i],
];

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export function sourceLabel(id) {
  return SOURCE_LABELS[id] ?? String(id);
}

/** Shared drag flag so status repaints defer while the owner drags a source row (S90-09). */
let sourceOrderDragging = false;

export function setSourceOrderDragging(active) {
  sourceOrderDragging = Boolean(active);
}

export function isSourceOrderDragging() {
  return sourceOrderDragging;
}

/** Keeps known, unique source ids in order; drops unknown entries. Empty falls back to DEFAULT_SOURCE_ORDER. */
export function cleanSourceOrder(raw) {
  if (!Array.isArray(raw)) return [...DEFAULT_SOURCE_ORDER];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item === "string" && KNOWN_SET.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out.length ? out : [...DEFAULT_SOURCE_ORDER];
}

/** Resolves a model's routing source: leg when not `pool`, else pool vendor, else `pool`. */
export function sourceOfModel(model) {
  const leg = model?.legId ?? model?.leg ?? "";
  if (leg && leg !== "pool") {
    if (leg === "muse") return "vendor:muse";
    const legSrc = `leg:${leg}`;
    if (KNOWN_SET.has(legSrc)) return legSrc;
    return "pool";
  }
  const haystack = [model?.vendor, model?.id, model?.label].filter(Boolean).join(" ");
  for (const [src, re] of VENDOR_PATTERNS) {
    if (re.test(haystack)) return src;
  }
  return "pool";
}

/** Swaps a source up (-1) or down (+1). Out-of-bounds moves return the list unchanged. */
export function moveSource(order, id, delta) {
  const list = cleanSourceOrder(order);
  const idx = list.indexOf(id);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  return next;
}

/** Moves `fromId` to the position currently occupied by `toId`. */
export function reorderSourceDrop(order, fromId, toId) {
  const list = cleanSourceOrder(order);
  const from = list.indexOf(fromId);
  const to = list.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Groups rows by source in `order`, preserving within-source order and appending omitted sources. */
export function orderRowsBySource(order, rows) {
  const effective = cleanSourceOrder(order);
  const explicitSet = new Set(effective);
  const full = [...effective];
  for (const id of DEFAULT_SOURCE_ORDER) {
    if (!explicitSet.has(id)) {
      explicitSet.add(id);
      full.push(id);
    }
  }
  const buckets = new Map(full.map((s) => [s, []]));
  for (const row of rows || []) {
    const src = sourceOfModel(row);
    const key = explicitSet.has(src) ? src : "pool";
    buckets.get(key)?.push({ ...row, sourceId: src, sourceLabel: sourceLabel(src) });
  }
  return full.flatMap((s) => buckets.get(s) ?? []);
}

const TIER_IDS = ["free", "savings", "balanced", "expensive"];
const TIER_TITLES = {
  free: "Free",
  savings: "Savings",
  balanced: "Balanced",
  expensive: "Expensive",
};

/** Computes the first qualifying funded model the source order (or Auto score order) would pick for each enabled tier (S90-08, S91-03). */
export function firstChoicesByTier(order, disabledTiers, models, { autoOrder = false } = {}) {
  const off = new Set(Array.isArray(disabledTiers) ? disabledTiers : []);
  const enabled = TIER_IDS.filter((t) => !off.has(t));
  const pool = Array.isArray(models) ? models : [];
  const funded = pool.filter(
    (m) => m && (typeof m.remainingPct !== "number" || m.remainingPct > 0) && !m.heldMinutes,
  );
  return enabled.map((tier) => {
    const maxIdx = TIER_IDS.indexOf(tier);
    const eligible = funded
      .filter(
        (m) =>
          !m.level ||
          (TIER_IDS.indexOf(m.level) >= 0 &&
            TIER_IDS.indexOf(m.level) <= maxIdx &&
            !off.has(m.level)),
      )
      .sort((a, b) => (b.score ?? b.aaScore ?? -1) - (a.score ?? a.aaScore ?? -1));
    const ordered = autoOrder
      ? eligible.map((m) => {
          const src = sourceOfModel(m);
          return { ...m, sourceId: src, sourceLabel: sourceLabel(src) };
        })
      : orderRowsBySource(order, eligible);
    const pick = ordered[0] ?? null;
    return {
      tier,
      title: TIER_TITLES[tier],
      model: pick,
      sourceId: pick ? pick.sourceId : null,
      sourceLabel: pick ? pick.sourceLabel : null,
    };
  });
}

/** Renders one preview line per enabled tier under the source order list. */
export function firstChoicesHtml(order, disabledTiers, models, { autoOrder = false } = {}) {
  const rows = firstChoicesByTier(order, disabledTiers, models, { autoOrder });
  if (!rows.length) return `<p class="hint srcPreviewEmpty">No enabled tiers.</p>`;
  const lines = rows
    .map((r) => {
      const rawLabel = r.model ? String(r.model.label || r.model.id) : "";
      const dupSource =
        Boolean(r.sourceLabel) &&
        rawLabel.toLowerCase().includes(String(r.sourceLabel).toLowerCase());
      const val = r.model
        ? dupSource
          ? esc(rawLabel)
          : `${esc(rawLabel)} · ${esc(r.sourceLabel)}`
        : "no funded model";
      return `<div class="srcPreviewLine" data-src-preview="${esc(r.tier)}"><strong>${esc(r.title)}:</strong> ${val}</div>`;
    })
    .join("");
  return `<div class="srcPreview" aria-label="First choice per enabled tier">${lines}</div>`;
}

/** Returns a plain sentence explaining edge states for the source order list (S90-13, S91-01, S91-03). */
export function orderStateMessage({
  order,
  models = [],
  hasSavedPrefs = true,
  legs,
  autoOrder = false,
} = {}) {
  const list = visibleSourceOrder(order, legs);
  if (Array.isArray(legs) && legs.length > 0 && list.length === 0) {
    return "No connected legs right now. Connect a leg in Settings → Legs.";
  }
  const all = Array.isArray(models) ? models : [];
  const funded = all.filter(
    (m) => m && (typeof m.remainingPct !== "number" || m.remainingPct > 0) && !m.heldMinutes,
  );
  if (all.length > 0 && funded.length === 0) {
    return "Every source is exhausted right now. Wait for a quota reset or enable another tier.";
  }
  if (autoOrder) {
    return "Auto is on: Iris picks the best funded model across connected sources. Uncheck Auto to drag or reorder sources.";
  }
  if (list.length === 1) {
    return `Only one source (${sourceLabel(list[0])}) is in your order. Use Reset order to restore all default sources.`;
  }
  if (all.length > 0) {
    const fundedSources = new Set(funded.map((m) => sourceOfModel(m)));
    const unfunded = list.filter((id) => {
      if (id === "pool") return !funded.some((m) => m.leg === "pool" || m.legId === "pool");
      return !fundedSources.has(id);
    });
    if (unfunded.length > 0 && unfunded.length < list.length) {
      return `No funded models in ${unfunded.map(sourceLabel).join(", ")}; Iris skips to the next funded source.`;
    }
  }
  if (!hasSavedPrefs) {
    return "No saved source order yet — using the default order until you move a source.";
  }
  return "";
}

/** Renders the Auto toggle and ordered connected-source list with 44px Move up / Move down buttons and Reset row. */
export function sourceOrderListHtml(
  order,
  { models = [], hasSavedPrefs = true, legs, autoOrder = false, includeAutoToggle = false } = {},
) {
  const list = visibleSourceOrder(order, legs);
  const autoHtml = includeAutoToggle
    ? `<label class="opt srcAutoToggle${autoOrder ? " cur" : ""}" style="display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer">` +
      `<input type="checkbox" id="srcOrderAuto" data-src-auto="1"${autoOrder ? " checked" : ""} style="width:18px;height:18px;flex:none">` +
      `<span class="lbl">Auto<span class="sub">Let Iris pick sources by score and budget; uncheck to sort below</span></span>` +
      `</label>`
    : "";
  const note = orderStateMessage({ order, models, hasSavedPrefs, legs, autoOrder });
  const noteHtml = note
    ? `<p class="hint srcStateMsg" data-src-state="1">${esc(note)}</p>`
    : "";
  const dimStyle = autoOrder ? ";opacity:.45;pointer-events:none" : "";
  const items = list
    .map((id, i) => {
      const label = sourceLabel(id);
      const upDis = autoOrder || i === 0 ? " disabled" : "";
      const dnDis = autoOrder || i === list.length - 1 ? " disabled" : "";
      const btnBase =
        "flex:0 0 44px;width:44px;height:44px;padding:0;margin:0;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;border:1px solid var(--line,#3c3c3c);background:var(--ctl,#2d2d2d);color:inherit;font-size:16px;";
      const upStyle = `${btnBase}${upDis ? "opacity:.35;cursor:not-allowed;" : "cursor:pointer;"}min-width:44px;min-height:44px`;
      const dnStyle = `${btnBase}${dnDis ? "opacity:.35;cursor:not-allowed;" : "cursor:pointer;"}min-width:44px;min-height:44px`;
      return (
        `<li class="srcOrderRow" draggable="${autoOrder ? "false" : "true"}" data-src-row="${esc(id)}" style="display:flex;align-items:center;gap:8px;margin:6px 0;padding:6px 8px 6px 12px;border-radius:10px;border:1px solid var(--line,#3c3c3c);background:rgba(255,255,255,.04);cursor:${autoOrder ? "default" : "grab"};touch-action:${autoOrder ? "auto" : "none"}">` +
        `<span class="srcOrderGrip" aria-hidden="true" style="opacity:.55;font-size:14px;line-height:1;user-select:none">⋮⋮</span>` +
        `<span class="srcOrderName" style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(label)}</span>` +
        `<button type="button" class="srcOrderBtn" data-src-move="${esc(id)}" data-src-dir="-1" aria-label="Move ${esc(label)} up" style="${upStyle}"${upDis}>↑</button>` +
        `<button type="button" class="srcOrderBtn" data-src-move="${esc(id)}" data-src-dir="1" aria-label="Move ${esc(label)} down" style="${dnStyle}"${dnDis}>↓</button>` +
        `</li>`
      );
    })
    .join("");
  const resetDis = autoOrder ? " disabled" : "";
  return (
    `${autoHtml}` +
    `${noteHtml}` +
    `<div class="srcOrderWrap${autoOrder ? " is-auto" : ""}" style="${autoOrder ? "opacity:.45;pointer-events:none" : ""}"${autoOrder ? ' aria-disabled="true"' : ""}>` +
    `<ol class="srcOrderList" aria-label="Routing source order" style="list-style:none;padding:0;margin:6px 0">${items}</ol>` +
    `<button type="button" class="opt" data-src-reset="1" style="min-height:44px${dimStyle}"${resetDis}>Reset order</button>` +
    `</div>`
  );
}

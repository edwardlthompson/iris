/**
 * 1-click default bot builders (using auto-routing) and per-bot usage helpers.
 */
const DAY_MS = 86_400_000;

export const HIGH_BOT_RUNS_24H = 20;
export const HIGH_BOT_COST_24H = 0.5;

function nextBotName(prefix, existingBots = []) {
  const names = new Set((existingBots || []).map((b) => String(b?.name || "").toLowerCase()));
  let n = 1;
  while (names.has(`${prefix} ${n}`.toLowerCase())) n += 1;
  return `${prefix} ${n}`;
}

/**
 * Builds a zero-setup `bot_save_bundle` for either `"chat"` (Chatbot) or `"schedule"` (Scheduled Bot)
 * with auto-routing (`model: undefined`) and sensible defaults.
 */
export function defaultNewBotBundle(kind, existingBots = []) {
  const isSched = kind === "schedule";
  const name = nextBotName(isSched ? "Scheduled Bot" : "Chatbot", existingBots);
  const bot = {
    name,
    systemPrompt: isSched
      ? "You are a sharp automated briefing and task assistant with web search. Deliver clear, concise, actionable updates."
      : "You are a direct, capable AI assistant with web search. Answer clearly and skip fluff.",
    mode: "chat",
    approval: "ask",
    replyTier: "balanced",
    webSearch: true,
  };
  const schedule = isSched
    ? {
        name,
        cron: "0 7 * * *",
        prompt: "Give me today's briefing and key updates.",
        notifyOn: "always",
        enabled: true,
      }
    : null;
  return { bot, schedule, deleteScheduleId: null };
}

/**
 * Computes `{ runs, runs24h, costUsd, cost24hUsd, lastAt }` from live thread entries when loaded,
 * falling back to the host-computed `hostUsage` summary.
 */
export function summarizeBotThreadUsage(entries, hostUsage = null, nowMs = Date.now()) {
  if (Array.isArray(entries) && entries.length > 0) {
    const cutoff = nowMs - DAY_MS;
    let runs = 0;
    let runs24h = 0;
    let costUsd = 0;
    let cost24hUsd = 0;
    let lastAt = null;
    for (const e of entries) {
      if (e?.role !== "bot" && e?.role !== "schedule") continue;
      runs += 1;
      const c = typeof e.costUsd === "number" && Number.isFinite(e.costUsd) ? e.costUsd : 0;
      costUsd += c;
      const at = Number(e.ts ?? e.at);
      if (Number.isFinite(at) && at > 0) {
        if (lastAt === null || at > lastAt) lastAt = at;
        if (at >= cutoff) {
          runs24h += 1;
          cost24hUsd += c;
        }
      }
    }
    return { runs, runs24h, costUsd, cost24hUsd, lastAt };
  }
  return {
    runs: Number(hostUsage?.runs) || 0,
    runs24h: Number(hostUsage?.runs24h) || 0,
    costUsd: Number(hostUsage?.costUsd) || 0,
    cost24hUsd: Number(hostUsage?.cost24hUsd) || 0,
    lastAt: hostUsage?.lastAt ?? null,
  };
}

/** True when a bot has high 24-hour activity or high spend. */
export function isHighBotUsage(u) {
  if (!u) return false;
  return u.runs24h >= HIGH_BOT_RUNS_24H || u.cost24hUsd >= HIGH_BOT_COST_24H || u.costUsd >= 2.0;
}

/** Compact usage label for bot cards and headers, e.g. "5 runs · $0.012". */
export function formatBotUsage(u) {
  if (!u || !u.runs) return "0 runs";
  const runs = `${u.runs} ${u.runs === 1 ? "run" : "runs"}`;
  const cost =
    u.costUsd >= 0.01 ? `$${u.costUsd.toFixed(2)}` : u.costUsd > 0 ? `$${u.costUsd.toFixed(4)}` : "$0.00";
  return `${runs} · ${cost}`;
}

export const BOT_SORT_OPTIONS = [
  { value: "recent", label: "Last used" },
  { value: "cost", label: "Highest cost" },
  { value: "runs", label: "Most active" },
  { value: "name", label: "A–Z" },
];

export function isDefaultBotName(name) {
  const s = String(name || "").trim();
  return !s || /^(?:Chatbot|Scheduled Bot)\s+\d+$/i.test(s);
}

/**
 * Generates a concise topic title (<= 34 chars) from a bot's first prompt.
 */
export function topicNameFromPrompt(text, existingBots = [], currentId = null) {
  let clean = String(text || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[`*_#>\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  clean = clean.replace(/^(?:hey|hi|hello|please|can you|could you|would you|help me|i need you to|i want you to)\s+/i, "").trim();
  if (!clean) return "";
  const words = clean.split(" ").filter(Boolean);
  let base = "";
  for (const w of words) {
    const next = base ? `${base} ${w}` : w;
    if (next.length > 34) break;
    base = next;
  }
  if (!base) base = clean.slice(0, 34).trim();
  base = base.replace(/[.,;:!?-]+$/, "").trim();
  if (!base) return "";
  base = base.charAt(0).toUpperCase() + base.slice(1);
  const taken = new Set(
    (existingBots || [])
      .filter((b) => b?.id !== currentId)
      .map((b) => String(b?.name || "").toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n += 1;
  return `${base} ${n}`;
}

/**
 * Sorts bots by `"recent"` (last used first, default), `"cost"`, `"runs"`, or `"name"`.
 */
export function sortBotsList(bots, { sortBy = "recent", getUsage } = {}) {
  const list = [...(bots || [])];
  const usageOf = (b) => (getUsage ? getUsage(b) : b?.usage) || { runs: 0, costUsd: 0, lastAt: 0 };
  list.sort((a, b) => {
    if (Boolean(a?.pinned) !== Boolean(b?.pinned)) return a?.pinned ? -1 : 1;
    const ua = usageOf(a);
    const ub = usageOf(b);
    if (sortBy === "name") return String(a?.name || "").localeCompare(String(b?.name || ""));
    if (sortBy === "cost") {
      return (ub.costUsd || 0) - (ua.costUsd || 0) || (ub.runs || 0) - (ua.runs || 0) || String(a?.name || "").localeCompare(String(b?.name || ""));
    }
    if (sortBy === "runs") {
      return (ub.runs || 0) - (ua.runs || 0) || (ub.costUsd || 0) - (ua.costUsd || 0) || String(a?.name || "").localeCompare(String(b?.name || ""));
    }
    // Default: "recent" — last used at the top.
    const ta = Number(ua.lastAt ?? a?.updatedAt ?? a?.createdAt ?? 0) || 0;
    const tb = Number(ub.lastAt ?? b?.updatedAt ?? b?.createdAt ?? 0) || 0;
    return tb - ta || (ub.runs || 0) - (ua.runs || 0) || String(a?.name || "").localeCompare(String(b?.name || ""));
  });
  return list;
}

/** True when a bot has a reply newer than `lastSeenMap[bot.id]` and is not currently selected. */
export function hasBotUnread(bot, usage, lastSeenMap = {}, selectedId = null) {
  if (!bot || bot.id === selectedId) return false;
  const lastAt = Number(usage?.lastAt || 0);
  if (!lastAt) return false;
  const seen = Number(lastSeenMap[bot.id] || 0);
  return seen > 0 ? lastAt > seen : false;
}

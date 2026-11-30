/**
 * The verbose Live view: what the agent thinks, runs, moves, removes and edits, as it happens.
 * Pure state and HTML builders (no DOM at import), so the rules can be tested in node.
 */
import { clock, esc } from "./live-feed-blocks.js";
import { advanceReveal, isRevealing } from "./stream-reveal.js";

const KEEP = 600;
const RESULT_LINES = 8;

let items = [];
let seq = 0;
let generation = 0;
/** True while the history is replayed: its thoughts are already complete, so they do not type out again. */
let replaying = false;
/** The highest sequence number applied for each prompt, so a repeated event is shown once. */
const lastSeq = new Map();
/** When each prompt started, so its end can show how long the turn took. */
const turnStart = new Map();

/** Starts a fresh stream (for example when the host changes). */
export function resetAgentStream() {
  items = [];
  seq = 0;
  generation += 1;
  lastSeq.clear();
  turnStart.clear();
}

/** False when this event was already applied (it came in both the history and the live stream). */
function fresh(ev) {
  if (!ev || !ev.turn || ev.seq === undefined) return true;
  const last = lastSeq.has(ev.turn) ? lastSeq.get(ev.turn) : -1;
  if (Number(ev.seq) <= last) return false;
  lastSeq.set(ev.turn, Number(ev.seq));
  return true;
}

/** Replaces the stream with the host's recent prompts, oldest first, each with its events. */
export function applyStreamHistory(turns) {
  resetAgentStream();
  replaying = true;
  try {
    for (const turn of turns || []) applyAgentEvents(turn.events || []);
  } finally {
    replaying = false;
  }
  return items.length;
}

export function agentStreamCount() {
  return items.length;
}

/** The items, oldest first. Read-only use: tests and the painter. */
export function agentStreamItems() {
  return items;
}

function closeOpenThoughts() {
  for (const it of items) if (it.kind === "thought") it.open = false;
}

function push(item) {
  closeOpenThoughts();
  items.push({ id: ++seq, at: Date.now(), ...item });
}

/** Adds live events from the host, in arrival order. Returns true when the stream changed. */
export function applyAgentEvents(events) {
  let changed = false;
  for (const ev of events || []) {
    if (!fresh(ev)) continue;
    const at = Number(ev?.at) || Date.now();
    switch (ev?.kind) {
      case "turn":
        if (ev.turn) turnStart.set(String(ev.turn), at);
        push({ kind: "prompt", prompt: String(ev.prompt || ""), at, turn: String(ev.turn || "") });
        break;
      case "start":
        push({ kind: "start", model: String(ev.model || ""), at });
        break;
      case "thought": {
        const part = ev.part === "thinking" ? "thinking" : "text";
        const last = items[items.length - 1];
        if (last && last.kind === "thought" && last.part === part && last.open) {
          last.text += String(ev.text || "");
        } else {
          const text = String(ev.text || "");
          // Live text types out; replayed history is shown whole.
          push({ kind: "thought", part, text, at, open: true, shown: replaying ? text.length : 0, pause: 0, carry: 0 });
        }
        break;
      }
      case "tool":
        push({ kind: "tool", verb: String(ev.verb || "using"), target: String(ev.target || ""), name: String(ev.name || ""), at });
        break;
      case "edit":
        push({
          kind: "edit",
          file: String(ev.file || ""),
          mode: String(ev.mode || "rewrite"),
          removed: Array.isArray(ev.removed) ? ev.removed.map(String) : [],
          added: Array.isArray(ev.added) ? ev.added.map(String) : [],
          more: Number(ev.more) || 0,
          at,
        });
        break;
      case "result":
        push({ kind: "result", ok: ev.ok !== false, text: String(ev.text || ""), at });
        break;
      case "end": {
        const began = ev.turn ? turnStart.get(String(ev.turn)) : lastPromptAt();
        push({
          kind: "end",
          stopReason: String(ev.stopReason || ""),
          at,
          elapsedMs: began ? Math.max(0, at - began) : null,
          usage: ev.usage
            ? {
                inputTokens: Number(ev.usage.inputTokens) || 0,
                outputTokens: Number(ev.usage.outputTokens) || 0,
                totalTokens: Number(ev.usage.totalTokens) || 0,
              }
            : null,
        });
        break;
      }
      case "note":
        push({ kind: "note", text: String(ev.text || ""), at });
        break;
      default:
        continue;
    }
    changed = true;
  }
  if (items.length > KEEP) items.splice(0, items.length - KEEP);
  return changed;
}

/** The first thought still typing out. Items after it wait, so the lines keep their order. */
function gateIndex() {
  return items.findIndex((it) => it.kind === "thought" && isRevealing(it.shown, it.text));
}

/** The items on screen: everything up to and including the thought now typing out. */
export function visibleItems() {
  const gate = gateIndex();
  return gate < 0 ? items : items.slice(0, gate + 1);
}

/**
 * Moves the typing reveal of the visible thoughts forward by `dtMs`. Returns true while any text is still to come.
 */
export function advanceAgentReveal(dtMs) {
  for (const it of items) {
    if (it.kind !== "thought") continue;
    const next = advanceReveal(it, it.text, dtMs);
    it.shown = next.shown;
    it.pause = next.pause;
    it.carry = next.carry;
    if (isRevealing(it.shown, it.text)) return true;
  }
  return false;
}

/** True while a thought is still typing out. */
export function agentRevealPending() {
  return gateIndex() >= 0;
}

/** The start of the newest prompt on screen, for an end event that names no turn. */
function lastPromptAt() {
  for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === "prompt") return items[i].at;
  return 0;
}

/** A span in short form: 8s, 1m 05s, 1h 02m. Empty when unknown. */
export function durationText(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return "";
  const s = Math.max(0, Math.round(Number(ms) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** A token count in short form: 999, 1.0k, 2.0M. */
export function tokensText(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v < 1000) return String(v);
  if (v < 1_000_000) return `${(v / 1000).toFixed(1)}k`;
  return `${(v / 1_000_000).toFixed(1)}M`;
}

/**
 * The tokens part of a turn's end line: " · 1.2k in · 300 out" when the leg reports both, otherwise its
 * total. Empty when the leg reported no usage.
 */
export function tokensPart(usage) {
  if (!usage) return "";
  if (usage.inputTokens || usage.outputTokens) {
    return ` · ${tokensText(usage.inputTokens)} in · ${tokensText(usage.outputTokens)} out`;
  }
  return usage.totalTokens ? ` · ${tokensText(usage.totalTokens)} tokens` : "";
}

const MODE_LABEL = { create: "CREATE", rewrite: "REWRITE", append: "APPEND", purge: "PURGE" };
const TONE = { removing: "remove", moving: "move", planning: "plan" };

/** The part of a thought on screen so far, with its caret while it is open or still typing out. */
function thoughtBody(it) {
  const total = String(it.text ?? "").length;
  const shown = Math.min(it.shown ?? total, total);
  const caret = it.open || shown < total ? `<span class="as-caret">▌</span>` : "";
  return `${esc(String(it.text ?? "").slice(0, shown))}${caret}`;
}

/** One stream item as HTML. Every item carries its id, so the painter can replace it in place. */
export function renderStreamItem(it) {
  const ts = `<span class="as-ts">${esc(clock(it.at))}</span>`;
  switch (it.kind) {
    case "prompt":
      return `<div class="as as-prompt" data-id="${it.id}">${ts}<span class="as-txt">▌ ${esc(it.prompt)}</span></div>`;
    case "start":
      return `<div class="as as-start" data-id="${it.id}">${ts}<span class="as-txt">▶ session started${it.model ? ` · ${esc(it.model)}` : ""}</span></div>`;
    case "thought": {
      const kind = it.part === "thinking" ? "as-think" : "as-say";
      return `<div class="as ${kind}" data-id="${it.id}">${ts}<span class="as-txt">${thoughtBody(it)}</span></div>`;
    }
    case "tool": {
      const tone = TONE[it.verb] ? ` tone-${TONE[it.verb]}` : "";
      return `<div class="as as-tool${tone}" data-id="${it.id}">${ts}<span class="as-verb">${esc(it.verb.toUpperCase())}</span><span class="as-target">${esc(it.target)}</span></div>`;
    }
    case "edit": {
      const removed = it.removed.map((l) => `<div class="ln del"><b>−</b><span>${esc(l) || "&nbsp;"}</span></div>`).join("");
      const added = it.added.map((l) => `<div class="ln add"><b>+</b><span>${esc(l) || "&nbsp;"}</span></div>`).join("");
      const more = it.more > 0 ? `<div class="as-more">… ${it.more} more line${it.more === 1 ? "" : "s"} not shown</div>` : "";
      return (
        `<section class="as as-edit mode-${esc(it.mode)}" data-id="${it.id}">` +
        `<header>${ts}<span class="as-verb">${MODE_LABEL[it.mode] || "EDIT"}</span>` +
        `<span class="as-file">▸ ${esc(it.file)}</span>` +
        `<span class="as-stat"><em class="add">+${it.added.length}</em> <em class="del">−${it.removed.length}</em></span></header>` +
        `<div class="as-body">${removed}${added}</div>${more}</section>`
      );
    }
    case "result": {
      const lines = it.text.split("\n").filter((l) => l !== "");
      const shown = lines.slice(0, RESULT_LINES).join("\n");
      const more = lines.length - RESULT_LINES;
      const tail = more > 0 ? `\n… ${more} more line${more === 1 ? "" : "s"}` : "";
      return `<div class="as as-res ${it.ok ? "ok" : "err"}" data-id="${it.id}">${ts}<span class="as-txt">└ ${esc(shown || (it.ok ? "done" : "failed"))}${esc(tail)}</span></div>`;
    }
    case "end": {
      const took = durationText(it.elapsedMs);
      const time = took ? ` · ${took}` : "";
      const tokens = tokensPart(it.usage);
      return `<div class="as as-end" data-id="${it.id}">${ts}<span class="as-txt">── turn complete · ${esc(it.stopReason)}${tokens}${time} ──</span></div>`;
    }
    case "note":
      return `<div class="as as-note" data-id="${it.id}">${ts}<span class="as-txt">${esc(it.text)}</span></div>`;
    default:
      return "";
  }
}

/** A short signature per item: a thought changes as its text types out and when it closes; the rest never change. */
function signature(it) {
  if (it.kind !== "thought") return "static";
  const total = String(it.text ?? "").length;
  return `${Math.min(it.shown ?? total, total)}:${it.open ? 1 : 0}`;
}

/**
 * Brings the feed element up to date with the stream. New items are appended, a typing thought updates its
 * text in place (the element itself stays, so nothing flickers), and items dropped from the front are removed.
 * Resets repaint everything.
 */
export function paintAgentStream(feedEl) {
  if (!feedEl) return;
  const st = feedEl.__irisStream || (feedEl.__irisStream = { generation: -1, sigs: new Map() });
  const shown = visibleItems();
  if (st.generation !== generation) {
    feedEl.innerHTML = shown.map(renderStreamItem).join("");
    st.generation = generation;
    st.sigs = new Map(shown.map((it) => [it.id, signature(it)]));
  } else {
    const present = new Set(shown.map((it) => it.id));
    for (const it of shown) {
      const sig = signature(it);
      const prev = st.sigs.get(it.id);
      if (prev === undefined) {
        feedEl.insertAdjacentHTML("beforeend", renderStreamItem(it));
      } else if (prev !== sig) {
        const old = feedEl.querySelector(`[data-id="${it.id}"]`);
        if (old && it.kind === "thought") old.querySelector(".as-txt").innerHTML = thoughtBody(it);
        else if (old) old.outerHTML = renderStreamItem(it);
      }
      st.sigs.set(it.id, sig);
    }
    for (const id of [...st.sigs.keys()]) {
      if (!present.has(id)) {
        feedEl.querySelector(`[data-id="${id}"]`)?.remove();
        st.sigs.delete(id);
      }
    }
  }
  if (!items.length && !feedEl.querySelector(".leEmpty")) {
    feedEl.innerHTML = `<div class="leEmpty">Waiting for the agent. Its thinking, edits and commands will stream here.</div>`;
  } else if (items.length && feedEl.querySelector(".leEmpty")) {
    feedEl.querySelector(".leEmpty")?.remove();
  }
}

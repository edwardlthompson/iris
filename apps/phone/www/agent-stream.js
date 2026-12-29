/**
 * The verbose Live view: what the agent thinks, runs, moves, removes and edits, as it happens.
 * Pure state and HTML builders (no DOM at import), so the rules can be tested in node.
 */
import { clock, esc } from "./live-feed-blocks.js";
import { categoryOf } from "./live-filter.js";
import { advanceReveal, isRevealing, REVEAL_CPS } from "./stream-reveal.js";

let items = [];
/** The categories shown (their keys), or null for all of them. The Live view sets it from the saved choice. */
let streamFilter = null;
let seq = 0;
let generation = 0;
/** True while the history is replayed: its thoughts are already complete, so they do not type out again. */
let replaying = false;
/** When true, live thoughts and actions appear immediately instead of typing out. */
let instantReveal = false;
/** True from a turn's start to its end, as the events say. */
let turnOpen = false;
/** The host's busy flag, from the last Live view update. The caret needs the turn and the host to agree. */
let hostBusy = false;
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
  turnOpen = false;
  hostBusy = false;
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
    showAllThoughts();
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

/** The categories to show (their keys), or null for all. Repaints the stream on the next paint. */
export function setStreamFilter(enabled) {
  streamFilter = Array.isArray(enabled) ? new Set(enabled) : null;
  generation += 1;
}

/** True when the filter shows this item's category. */
function isShown(it) {
  return !streamFilter || streamFilter.has(categoryOf(it));
}

/** Sets whether live items appear immediately (true) or type out line by line (false). */
export function setInstantReveal(on) {
  instantReveal = Boolean(on);
  if (instantReveal) showAllThoughts();
}

export function isInstantReveal() {
  return instantReveal;
}
/** The host's busy flag, from the Live view's last update. The caret needs it together with an open turn. */
export function setHostBusy(busy) {
  hostBusy = Boolean(busy);
}

/** The caret shows only while a turn runs and the host agrees that it is busy. */
function caretOn() {
  return turnOpen && hostBusy;
}

function closeOpenThoughts() {
  for (const it of items) if (it.kind === "thought") it.open = false;
}

function push(item) {
  closeOpenThoughts();
  items.push({ id: ++seq, at: Date.now(), ...item });
}

/**
 * Adds live events from the host, in arrival order. Returns true when the stream changed. onApplied, when given,
 * is called with each event that was added (not a repeat), so the Live view can read it aloud once.
 */
export function applyAgentEvents(events, onApplied) {
  let changed = false;
  for (const ev of events || []) {
    if (!fresh(ev)) continue;
    const at = Number(ev?.at) || Date.now();
    switch (ev?.kind) {
      case "turn":
        showAllThoughts();
        turnOpen = true;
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
          // Live text types out unless instant mode is on; replayed history is shown whole.
          push({
            kind: "thought",
            part,
            text,
            at,
            open: true,
            shown: replaying || instantReveal ? text.length : 0,
            pause: 0,
            carry: 0,
          });
        }
        break;
      }
      case "tool": {
        const target = String(ev.target || "");
        push({
          kind: "tool",
          verb: String(ev.verb || "using"),
          target,
          name: String(ev.name || ""),
          at,
          shown: replaying || instantReveal ? target.length : 0,
          pause: 0,
          carry: 0,
        });
        break;
      }
      case "edit": {
        const file = editFilePath(ev);
        const diffLines = Array.isArray(ev.lines) ? ev.lines : [];
        const removed = Array.isArray(ev.removed)
          ? ev.removed
          : diffLines.filter((l) => l?.k === "-");
        const added = Array.isArray(ev.added)
          ? ev.added
          : diffLines.filter((l) => l?.k !== "-");
        push({
          kind: "edit",
          file,
          mode: String(ev.mode || "rewrite"),
          removed: removed.map(editLineText),
          added: added.map(editLineText),
          summary: String(ev.summary || ev.text || ""),
          at,
        });
        break;
      }
      case "result": {
        const text = String(ev.text || "");
        const last = items[items.length - 1];
        if (ev.append && last && last.kind === "result" && last.stream && last.ok === (ev.ok !== false)) {
          last.text = (last.text ? `${last.text}\n${text}` : text).slice(-16000);
        } else {
          const item = { kind: "result", ok: ev.ok !== false, text, stream: Boolean(ev.append), at };
          item.shown = replaying || instantReveal ? revealText(item).length : 0;
          item.pause = 0;
          item.carry = 0;
          push(item);
        }
        break;
      }
      case "end": {
        turnOpen = false;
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
        push({
          kind: "note",
          text: String(ev.text || ""),
          ...(ev.tag ? { tag: String(ev.tag) } : {}),
          at,
        });
        break;
      case "error":
        push({
          kind: "error",
          text: String(ev.text || ev.detail || ev.reason || "Error"),
          at,
        });
        break;
      case "proof_receipt":
        push({
          kind: "proof_receipt",
          text: String(ev.summary || ev.text || "Verification receipt"),
          ok: ev.ok !== false,
          at,
        });
        break;
      case "sent":
        push({
          kind: "sent",
          text: String(ev.text || ""),
          labels: Array.isArray(ev.labels) ? ev.labels.map(String) : [],
          at,
        });
        break;
      default:
        continue;
    }
    changed = true;
    onApplied?.(ev);
  }
  return changed;
}

function isRevealKind(it) {
  return it.kind === "thought" || it.kind === "tool" || it.kind === "result";
}

function resultBodyText(it) {
  const shown = String(it.text ?? "").split("\n").filter((l) => l !== "").join("\n");
  if (it.stream && !shown) return "";
  return shown || (it.ok ? "done" : "failed");
}

function revealText(it) {
  if (it.kind === "thought") return String(it.text ?? "");
  if (it.kind === "tool") return String(it.target ?? "");
  if (it.kind === "result") return resultBodyText(it);
  return "";
}

/**
 * The first shown thought or action still typing out. Items after it wait, so the lines keep their order.
 * A hidden item does not wait: nothing of it is on screen to hold anything back.
 */
function gateIndex() {
  return items.findIndex((it) => isRevealKind(it) && isRevealing(it.shown, revealText(it)) && isShown(it));
}

/** The items on screen: everything up to the shown thought or action now typing out, without the hidden ones. */
export function visibleItems() {
  const gate = gateIndex();
  const upTo = gate < 0 ? items : items.slice(0, gate + 1);
  return upTo.filter(isShown);
}

/** Why the stream shows nothing: "waiting" before any item, "filtered" when the filter hides them all, else "". */
export function emptyMessage() {
  if (!items.length) return "waiting";
  return visibleItems().length ? "" : "filtered";
}

/**
 * Moves the typing reveal of the visible thoughts and actions forward by `dtMs`, at `cps` characters a second. Returns true
 * while any text is still to come.
 */
export function advanceAgentReveal(dtMs, cps = REVEAL_CPS) {
  for (const it of items) {
    if (!isRevealKind(it)) continue;
    const text = revealText(it);
    if (!isShown(it)) {
      // Hidden by the filter: nothing is drawn, so it does not type, and it does not hold back the shown ones.
      it.shown = text.length;
      it.pause = 0;
      it.carry = 0;
      continue;
    }
    const next = advanceReveal(it, text, dtMs, cps);
    it.shown = next.shown;
    it.pause = next.pause;
    it.carry = next.carry;
    if (isRevealing(it.shown, text)) return true;
  }
  return false;
}

/** True while a thought or action is still typing out. */
export function agentRevealPending() {
  return gateIndex() >= 0;
}

/** What is still typing out: "" when nothing is queued, "typing" while the turn runs, "finishing" once it has ended. */
export function revealQueue() {
  if (!agentRevealPending()) return "";
  return caretOn() ? "typing" : "finishing";
}

/** Shows every thought and action in full at once. The "Show all" pill calls it. */
export function showAllThoughts() {
  for (const it of items) {
    if (!isRevealKind(it)) continue;
    it.shown = revealText(it).length;
    it.pause = 0;
    it.carry = 0;
  }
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

/** Host edit events name the file in different fields; a block must never be anonymous. */
export function editFilePath(ev) {
  for (const v of [ev?.file, ev?.path, ev?.fileName, ev?.target, ev?.detail]) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "unknown file";
}

/** A changed line can arrive as text or as a { k, n, s } diff line. */
function editLineText(l) {
  if (l == null) return "";
  if (typeof l === "object") return String(l.s ?? l.text ?? l.line ?? l.content ?? "");
  return String(l);
}

function editLineRows(lines, kind) {
  const sign = kind === "del" ? "−" : "+";
  return (Array.isArray(lines) ? lines : [])
    .map(
      (l) =>
        `<div class="ln ${kind}"><b>${sign}</b><span>${esc(editLineText(l)) || "&nbsp;"}</span></div>`,
    )
    .join("");
}

/** The part of a thought on screen so far, with its caret while the turn runs and the thought is open or typing. */
function thoughtBody(it) {
  const total = String(it.text ?? "").length;
  const shown = Math.min(it.shown ?? total, total);
  const caret = caretFor(it, shown, total) ? `<span class="as-caret">▌</span>` : "";
  return `${esc(String(it.text ?? "").slice(0, shown))}${caret}`;
}

/** The part of a tool action's target on screen so far, with its caret while typing. */
function toolTargetBody(it) {
  const full = String(it.target ?? "");
  const total = full.length;
  const shown = Math.min(it.shown ?? total, total);
  const caret = caretFor(it, shown, total) ? `<span class="as-caret">▌</span>` : "";
  return `${esc(full.slice(0, shown))}${caret}`;
}

/** The part of a result action on screen so far, with its caret while typing. */
function resultBody(it) {
  const full = revealText(it);
  const total = full.length;
  const shown = Math.min(it.shown ?? total, total);
  const caret = caretFor(it, shown, total) ? `<span class="as-caret">▌</span>` : "";
  return `└ ${esc(full.slice(0, shown))}${caret}`;
}

/** A thought or action gets its caret while it is open or still typing out, and only while the turn runs. */
function caretFor(it, shown, total) {
  return caretOn() && (Boolean(it.open) || shown < total);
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
      return `<div class="as as-tool${tone}" data-id="${it.id}">${ts}<span class="as-verb">${esc(it.verb.toUpperCase())}</span><span class="as-target">${toolTargetBody(it)}</span></div>`;
    }
    case "edit": {
      const file = editFilePath(it);
      const removed = it.removed || [];
      const added = it.added || [];
      const changes = editLineRows(removed, "del") + editLineRows(added, "add");
      // With no diff lines the block still says which file changed and what the edit was.
      const body =
        changes ||
        `<div class="ln add"><b>+</b><span>${esc(it.summary || `modified ${file}`)}</span></div>`;
      return (
        `<section class="as as-edit mode-${esc(it.mode)}" data-id="${it.id}" data-file="${esc(file)}">` +
        `<header>${ts}<span class="as-verb">${MODE_LABEL[it.mode] || "EDIT"}</span>` +
        `<span class="as-file" title="${esc(file)}">▸ ${esc(file)}</span>` +
        `<span class="as-stat"><em class="add">+${added.length}</em> <em class="del">−${removed.length}</em></span></header>` +
        `<div class="as-body">${body}</div></section>`
      );
    }
    case "result": {
      const cls = it.stream ? "as-txt as-cmd-out" : "as-txt";
      return `<div class="as as-res ${it.ok ? "ok" : "err"}" data-id="${it.id}">${ts}<span class="${cls}">${resultBody(it)}</span></div>`;
    }
    case "end": {
      const took = durationText(it.elapsedMs);
      const time = took ? ` · ${took}` : "";
      const tokens = tokensPart(it.usage);
      return `<div class="as as-end" data-id="${it.id}">${ts}<span class="as-txt">── turn complete · ${esc(it.stopReason)}${tokens}${time} ──</span></div>`;
    }
    case "note":
      return `<div class="as as-note" data-id="${it.id}">${ts}<span class="as-txt">${esc(it.text)}</span></div>`;
    case "sent": {
      // Collapsed by default: one line naming the sections added, opened to read the text the model received.
      const names = (it.labels || []).join(", ");
      return (
        `<details class="as as-sent" data-id="${it.id}">` +
        `<summary>${ts}<span class="as-txt">Sent as${names ? ` · ${esc(names)}` : ""}</span></summary>` +
        `<pre class="as-sentText">${esc(it.text)}</pre></details>`
      );
    }
    default:
      return "";
  }
}

/** A short signature per item: thoughts and actions change as text types out, when closed, and when caret comes or goes. */
function signature(it) {
  if (!isRevealKind(it)) return "static";
  const text = revealText(it);
  const total = text.length;
  const shown = Math.min(it.shown ?? total, total);
  return `${it.kind === "result" ? (it.ok ? 1 : 0) : it.open ? 1 : 0}:${total}:${shown}:${caretFor(it, shown, total) ? 1 : 0}`;
}

/**
 * Brings the feed element up to date with the stream. New items are appended, a typing thought updates its
 * text in place (the element itself stays, so nothing flickers), and items dropped from the front are removed.
 * Resets repaint everything.
 */
export function paintAgentStream(feedEl) {
  if (!feedEl) return false;
  const st = feedEl.__irisStream || (feedEl.__irisStream = { generation: -1, sigs: new Map() });
  const shown = visibleItems();
  let editShown = false;
  if (st.generation !== generation) {
    feedEl.innerHTML = shown.map(renderStreamItem).join("");
    st.generation = generation;
    st.sigs = new Map(shown.map((it) => [it.id, signature(it)]));
    editShown = shown.some((it) => it.kind === "edit");
  } else {
    const present = new Set(shown.map((it) => it.id));
    for (const it of shown) {
      const sig = signature(it);
      const prev = st.sigs.get(it.id);
      if (prev === undefined) {
        const html = renderStreamItem(it);
        if (html) {
          feedEl.insertAdjacentHTML("beforeend", html);
          feedEl.lastElementChild?.classList.add("fresh");
          if (it.kind === "edit") editShown = true;
        }
      } else if (prev !== sig) {
        const old = feedEl.querySelector(`[data-id="${it.id}"]`);
        if (old && it.kind === "thought") old.querySelector(".as-txt").innerHTML = thoughtBody(it);
        else if (old && it.kind === "tool") old.querySelector(".as-target").innerHTML = toolTargetBody(it);
        else if (old && it.kind === "result") old.querySelector(".as-txt").innerHTML = resultBody(it);
        else if (old) {
          old.outerHTML = renderStreamItem(it);
          if (it.kind === "edit") editShown = true;
        }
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
  const msg = emptyMessage();
  const empty = feedEl.querySelector(".leEmpty");
  if (!msg) {
    empty?.remove();
  } else if (!empty || empty.dataset.msg !== msg) {
    empty?.remove();
    feedEl.insertAdjacentHTML("afterbegin", emptyHtml(msg));
  }
  return editShown;
}

/** The line shown in an empty stream: waiting for the agent, or everything hidden by the filter. */
function emptyHtml(msg) {
  const text =
    msg === "filtered"
      ? "Every kind of item is hidden. Open Filter to show more."
      : "Waiting for the agent. Its thinking, edits and commands will stream here.";
  return `<div class="leEmpty" data-msg="${msg}">${text}</div>`;
}

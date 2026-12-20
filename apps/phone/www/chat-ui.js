/** Agent-native chat thread renderer with program/model/effort/timestamp headers, markdown, tool cards, and live turn pulse. */
import { escalateButtonHtml, escalateTargetIndex } from "./escalate-ui.js";
import { formatElapsed, normalizeRunners, runCountLabel, runTitle } from "./run-card-model.js";
import { extractFailureSummary, failureCardHtml } from "./quick-chips.js";
import { bindLongPressCopy } from "./message-copy.js";
import { renderRichMarkdown } from "./rich-markdown.js";
import { isLoopbackUrl } from "./link-guard.js";
import { followUpChipsHtml } from "./chat-ux.js";
import { proofReceiptHtml } from "./proof-receipt.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/** Formats a prompt or turn timestamp with both calendar date and clock time, never containing " · ". */
export function formatTurnDateTime(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return "";
  try {
    return new Date(n)
      .toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .replace(/\s*·\s*/g, " ");
  } catch {
    return "";
  }
}

const LEGACY_TIME_OR_DATETIME_RE =
  /^(?:[A-Z][a-z]{2}\s+\d{1,2},\s*\d{4},?\s+)?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$|^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/i;

export function parseLegacyHeader(raw) {
  const m = /^\[([^\]]+)\]\r?\n?([\s\S]*)$/.exec(String(raw || ""));
  if (!m) return { parts: [], body: String(raw || "") };
  return {
    parts: m[1]
      .split("·")
      .map((s) => s.trim())
      .filter(Boolean),
    body: m[2] || "",
  };
}

export function itemMeta(it) {
  if (it.body !== undefined || it.program || (it.text !== undefined && it.t === undefined)) {
    return {
      program: it.program || (it.role === "user" ? "You" : ""),
      model: it.model || "",
      effort: it.effort || "",
      time: it.time || formatTurnDateTime(it.ts),
      snapshotId: it.snapshotId || "",
      body: it.body !== undefined ? it.body : it.text !== undefined ? it.text : it.t || "",
    };
  }
  const { parts, body } = parseLegacyHeader(it.t);
  let time = "";
  if (parts.length && LEGACY_TIME_OR_DATETIME_RE.test(parts[parts.length - 1])) {
    time = parts.pop();
  }
  const program = parts.shift() || "";
  let effort = "";
  if (parts.length && /^(low|medium|high|xhigh|max|savings|balanced|performance)$/i.test(parts[parts.length - 1])) {
    effort = parts.pop();
  }
  const model = parts.join(" · ");
  return { program, model, effort, time: time || formatTurnDateTime(it.ts), snapshotId: it.snapshotId || "", body };
}

function progClass(program) {
  const p = String(program || "").toLowerCase();
  if (p.includes("antigravity")) return "p-ag";
  if (p.includes("claude")) return "p-claude";
  if (p.includes("pool") || p.includes("venice")) return "p-pool";
  return "p-cursor";
}

function renderMetaBar({ program, model, effort, time, snapshotId, onToggleCondensed, condensed }) {
  if (!program && !model && !time && !snapshotId) return "";
  const prog = program
    ? `<span class="mProg ${progClass(program)}"><i></i>${esc(program)}</span>`
    : "";
  const mod = model ? `<span class="mModel">${esc(model)}</span>` : "";
  const eff = effort ? `<span class="mEffort">${esc(effort)}</span>` : "";
  const tm = time ? `<span class="mTime">${esc(time)}</span>` : "";
  const rewindBtn = snapshotId
    ? `<button type="button" class="rewindTurnBtn" data-rewind-turn="${esc(snapshotId)}" title="Rewind files to before this turn">↺ Rewind</button>`
    : "";
  const condensedBtn = onToggleCondensed
    ? `<button type="button" class="condensedToggle" data-condensed-toggle title="Toggle condensed view">${condensed ? "Full" : "Condensed"}</button>`
    : "";
  return `<div class="msgMeta">${prog}${mod}${eff}${tm}${rewindBtn}${condensedBtn}</div>`;
}

/** Only allow links that cannot execute script: http(s), mailto, and relative paths. */
function safeMdHref(raw) {
  const s = String(raw ?? "").trim();
  if (isLoopbackUrl(s)) return "";
  if (/^(https?:\/\/|mailto:|\/|#|\.\/|\.\.\/)/i.test(s) && !/[\s"'<>]/.test(s)) return s;
  return "";
}

export function inlineMd(src) {
  const codes = [];
  const links = [];
  let s = esc(src).replace(/`([^`\n]+)`/g, (_, c) => {
    const idx = codes.push(`<code>${c}</code>`) - 1;
    return `\u0000C${idx}\u0000`;
  });
  // Markdown links [label](url): keep the label, drop the raw bracket/url clutter.
  // Invalid/unsafe URLs render as plain label text rather than a broken anchor.
  s = s.replace(/\[([^\]\n]+)\]\(([^)\n]+)\)/g, (whole, label, href) => {
    const safe = safeMdHref(href);
    if (!safe) return label;
    const idx =
      links.push(
        `<a class="chatLink" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`,
      ) - 1;
    return `\u0000L${idx}\u0000`;
  });
  s = s
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  return s
    .replace(/\u0000L(\d+)\u0000/g, (_, i) => links[Number(i)] || "")
    .replace(/\u0000C(\d+)\u0000/g, (_, i) => codes[Number(i)] || "");
}

function renderAgentMarkdown(raw) {
  return renderRichMarkdown(raw);
}

function renderToolCard(meta) {
  const lines = String(meta.body || "").split(/\r?\n/);
  const head = lines[0] || "tool";
  const rest = lines.slice(1).join("\n").replace(/^→\s*/, "").trim();
  const isCmd = head.startsWith("$");
  const editMatch = /^(?:edit_file|write_file|read_file|Edit|Write|Read|StrReplace)\s+(.+)$/i.exec(head);
  const exitMatch = /exit(?:ed with code)?\s+(-?\d+)/i.exec(rest);
  const exitBadge = exitMatch
    ? `<span class="tBadge ${exitMatch[1] === "0" ? "ok" : "err"}">${exitMatch[1] === "0" ? "✓ 0" : `✕ ${exitMatch[1]}`}</span>`
    : "";
  const icon = isCmd ? "$" : editMatch ? "✎" : "⚙";
  const editPath = editMatch ? editMatch[1].trim() : "";
  const isWriteEdit = editMatch && /^(?:edit_file|write_file|Edit|Write|StrReplace)\s+/i.test(head);
  const hunkBar = isWriteEdit
    ? `<span class="hunkActions"><button type="button" class="hunkBtn ok" data-hunk-accept="${esc(editPath)}">✓ Accept</button><button type="button" class="hunkBtn err" data-hunk-revert="${esc(editPath)}">↺ Revert</button></span>`
    : "";
  const fileAttr = editMatch ? ` data-open-file="${esc(editPath)}"` : "";
  const failCard = failureCardHtml(extractFailureSummary(rest));
  const isSubagent = /^(?:spawn_subagent|parallel_agents|subagent)\b/i.test(head);
  if (isSubagent) {
    return `${renderMetaBar(meta)}<details class="workerCard toolCard"${fileAttr}><summary class="toolHead"><span class="tIcon">🤖</span><span class="tCmd">${esc(head)}</span>${exitBadge}</summary>${rest ? `<div class="toolOut">${esc(rest)}</div>` : ""}</details>${failCard}`;
  }
  return `${renderMetaBar(meta)}<div class="toolCard${editMatch ? " is-edit" : ""}"${fileAttr}><div class="toolHead"><span class="tIcon">${icon}</span><span class="tCmd">${esc(head)}</span>${exitBadge}${hunkBar}</div>${rest ? `<div class="toolOut">${esc(rest)}</div>` : ""}</div>${failCard}`;
}

let liveTickTimer = 0;
let liveStartedAt = 0;
let runCardOpen = false;
/** The stage the run card shows right now ("Sending…", "Routing to …"). Empty when the card is not in a turn. */
let runStageText = "";

/** Sets what the run card says. The page calls this at send, and the host's stage on each poll. */
export function setRunStage(text) {
  const next = String(text || "");
  if (next === runStageText) return;
  runStageText = next;
  if (lastRender) renderChat(lastRender.items, lastRender.itemsEl, lastRender.emptyEl, lastRender.opts);
}

function runRowHtml(r) {
  const age =
    r.since != null
      ? `<span class="runAge" data-run-since="${r.since}">${formatElapsed((Date.now() - r.since) / 1000)}</span>`
      : "";
  return `<li class="runRow"><span class="runDot"></span><span class="runName">${esc(r.label)}</span><span class="runDo">${esc(r.activity || "Working…")}</span>${age}</li>`;
}

function renderRunCard(runners, activeHint) {
  const card = document.createElement("div");
  card.className = `liveTurnCard runCard${runCardOpen ? " is-open" : ""}`;
  card.innerHTML =
    `<div class="liveShimmer"></div>` +
    `<div class="runHead" data-run-toggle role="button" aria-expanded="${runCardOpen}">` +
    `<span class="liveOrb"></span>` +
    `<span class="runTitle">${esc(runTitle(runStageText))}</span>` +
    `<span class="liveElapsed" data-live-elapsed>0:00</span>` +
    `<span class="runCount">${esc(runCountLabel(runners.length))}</span>` +
    `<span class="runChevron" aria-hidden="true">▾</span>` +
    `<button type="button" class="runStop" data-stop>Stop</button>` +
    `</div>` +
    `<ul class="runList">${runners.map(runRowHtml).join("")}</ul>`;
  if (activeHint) card.setAttribute("title", activeHint);
  return card;
}

function syncLiveTimer(itemsEl, busy, busySince) {
  if (!busy) {
    liveStartedAt = 0;
    if (liveTickTimer) {
      clearInterval(liveTickTimer);
      liveTickTimer = 0;
    }
    return;
  }
  if (typeof busySince === "number" && busySince > 0) liveStartedAt = busySince;
  else if (!liveStartedAt) liveStartedAt = Date.now();
  const paint = () => {
    const el = itemsEl?.querySelector("[data-live-elapsed]");
    if (el) el.textContent = formatElapsed((Date.now() - liveStartedAt) / 1000);
    itemsEl?.querySelectorAll("[data-run-since]").forEach((node) => {
      const since = Number(node.getAttribute("data-run-since"));
      if (since) node.textContent = formatElapsed((Date.now() - since) / 1000);
    });
  };
  paint();
  if (!liveTickTimer) liveTickTimer = setInterval(paint, 1000);
}

/** The last chat the page drew, so the run card can be updated on its own (for example, when a prompt is sent). */
let lastRender = null;

/** A long press on a sent message or a reply copies its whole text (message-copy.js); the result shows beside it. */
function bindMessageCopy(row, body) {
  const target = row.querySelector(".bubble, .assistantBody");
  if (!target) return;
  bindLongPressCopy(target, {
    getText: () => body,
    onCopied: (ok) => flashCopyNote(row, ok),
  });
}

function flashCopyNote(row, ok) {
  row.querySelector(".copyNote")?.remove();
  const note = document.createElement("span");
  note.className = "copyNote";
  note.setAttribute("role", "status");
  note.textContent = ok ? "Copied" : "Copy failed";
  row.appendChild(note);
  setTimeout(() => note.remove(), 1500);
}

/**
 * The Condensed view: each turn keeps its prompt and its final reply. Tool steps and narration between them are
 * dropped. A turn still without a reply keeps only its prompt. Items before the first prompt keep their final reply.
 * A list with no prompt at all is returned as it is.
 */
export function condenseTurns(items) {
  if (!items.some((it) => it.k === "human")) return items;
  const out = [];
  let turn = { human: null, reply: null };
  const flush = () => {
    if (turn.human) out.push(turn.human);
    if (turn.reply) out.push(turn.reply);
  };
  for (const it of items) {
    if (it.k === "human") {
      flush();
      turn = { human: it, reply: null };
    } else if (it.k === "assistant" && !it.tool) {
      turn.reply = it;
    }
  }
  flush();
  return out;
}

export function renderChat(items, itemsEl, emptyEl, opts = {}) {
  if (!itemsEl) return;
  lastRender = { items, itemsEl, emptyEl, opts };
  const busy = Boolean(opts.busy);
  const activity = opts.activity || "";
  const activeHint = opts.activeLabel || "";
  const runners = normalizeRunners(opts.runners, {
    busy,
    label: activeHint,
    activity,
    since: opts.busySince,
  });
  const sig =
    (items || []).map((it) => `${it.k}\u0001${it.t}`).join("\u0002") +
    `\u0003${busy ? 1 : 0}\u0003${activity}\u0003${activeHint}\u0003${runners.map((r) => r.label).join("|")}\u0003${runStageText}\u0003${opts.condensed ? 1 : 0}`;
  // Toggling condensed changes which rows are shown even when the item list is unchanged.
  const condensedChanged = itemsEl.dataset.condensed !== (opts.condensed ? "1" : "0");
  if (!condensedChanged && itemsEl.dataset.sig === sig) return;
  itemsEl.dataset.sig = sig;
  itemsEl.dataset.condensed = opts.condensed ? "1" : "0";
  const list = itemsEl.closest("#list");
  const nearBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 90;
  const keep = list ? list.scrollTop : 0;

  // Flicker-free streaming Markdown: if only the last assistant item grew, patch it in-place.
  const lastIdx = (items?.length || 0) - 1;
  if (
    !condensedChanged &&
    lastIdx >= 0 &&
    itemsEl.children.length === items.length &&
    items[lastIdx]?.k === "assistant"
  ) {
    const lastRow = itemsEl.children[lastIdx];
    const bodyEl = lastRow?.querySelector?.(".assistantBody");
    if (bodyEl) {
      const meta = itemMeta(items[lastIdx]);
      bodyEl.innerHTML = renderAgentMarkdown(meta.body);
      if (list) list.scrollTop = nearBottom ? list.scrollHeight : keep;
      return;
    }
  }
  itemsEl.replaceChildren();

  if (!items?.length && !busy) {
    const pin0 = document.getElementById("runPin");
    if (pin0) {
      pin0.replaceChildren();
      pin0.hidden = true;
    }
    emptyEl?.removeAttribute("hidden");
    syncLiveTimer(itemsEl, false);
    return;
  }
  emptyEl?.setAttribute("hidden", "");

  // Condensed view (only once the host is idle): every prompt, and each turn's final reply.
  const renderItems = opts.condensed && !busy ? condenseTurns(items || []) : items || [];

  const escalateAt = opts.onEscalate ? escalateTargetIndex(renderItems, busy) : -1;
  for (const [at, it] of renderItems.entries()) {
    const meta = itemMeta(it);
    const row = document.createElement("div");
    row.className = `msg ${it.k === "human" ? "human" : it.k === "tool" ? "tool-row" : "assistant-row"}`;
    if (it.k === "human") {
      row.innerHTML = `${renderMetaBar({ ...meta, onToggleCondensed: opts.onToggleCondensed, condensed: opts.condensed })}<div class="bubble">${esc(meta.body)}</div><div class="msgActions"><button type="button" class="rewindTurnBtn" data-edit-fork title="Edit & fork from here">✎ Edit</button></div>`;
      row.dataset.rawBody = meta.body || "";
    } else if (it.k === "tool") {
      row.innerHTML = renderToolCard(meta);
    } else {
      const hasPreview = /```(?:html|svg|mermaid)\r?\n/i.test(meta.body || "") || /\|[^\n]+\|\r?\n\|[\s:-]+\|/.test(meta.body || "");
      const artBtn = hasPreview
        ? `<button type="button" class="rewindTurnBtn" data-open-artifact title="Open artifact preview & export">◫ Preview / Export</button>`
        : "";
      const regenBtn = `<button type="button" class="rewindTurnBtn" data-regen-msg title="Regenerate response">↻ Regen</button>`;
      // A reply the host says this chat can branch from: a new chat starts from it.
      const branchBtn = opts.canBranchItem?.(it)
        ? `<button type="button" class="rewindTurnBtn" data-branch-from="${esc(it.branch.atMessageId)}" data-branch-leg="${esc(it.branch.leg)}" title="Branch this chat into a new one that starts from this reply">⑂ Branch</button>`
        : "";
      const chips = !busy && at === renderItems.length - 1 ? followUpChipsHtml() : "";
      const receiptData =
        it.proofReceipt || (!busy && at === renderItems.length - 1 ? opts.latestProofReceipt : null);
      const receiptCard = receiptData ? proofReceiptHtml(receiptData) : "";
      row.innerHTML = `${renderMetaBar({ ...meta, onToggleCondensed: opts.onToggleCondensed, condensed: opts.condensed })}<div class="assistant assistantBody">${renderAgentMarkdown(meta.body)}</div>${receiptCard}<div class="msgActions">${regenBtn}${branchBtn}${artBtn}</div>${chips}${at === escalateAt ? escalateButtonHtml() : ""}`;
      row.dataset.rawBody = meta.body || "";
    }
    if (it.k !== "tool") bindMessageCopy(row, meta.body);
    itemsEl.appendChild(row);
  }

  // The run card is pinned above the composer: it stays in view from the send until the final reply.
  const pin = document.getElementById("runPin");
  if (pin) {
    pin.replaceChildren();
    if (busy) pin.appendChild(renderRunCard(runners, activeHint));
    pin.hidden = !busy;
  }
  syncLiveTimer(pin || itemsEl, busy, opts.busySince);

  const onRunClick = (ev) => {
    if (ev.target.closest("[data-escalate]")) {
      opts.onEscalate?.();
      return;
    }
    if (ev.target.closest("[data-stop]")) {
      opts.onStop?.();
      return;
    }
    const toggle = ev.target.closest("[data-run-toggle]");
    if (toggle) {
      runCardOpen = !runCardOpen;
      const card = toggle.closest(".runCard");
      card?.classList.toggle("is-open", runCardOpen);
      toggle.setAttribute("aria-expanded", runCardOpen ? "true" : "false");
      return;
    }
    const fixBtn = ev.target.closest("[data-fix-failure]");
    if (fixBtn) {
      try {
        opts.onFixFailure?.(decodeURIComponent(fixBtn.getAttribute("data-fix-failure") || ""));
      } catch {
        opts.onFixFailure?.(fixBtn.getAttribute("data-fix-failure") || "");
      }
      return;
    }
    const file = ev.target.closest("[data-open-file]");
    if (file) opts.onOpenFile?.(file.getAttribute("data-open-file"));
    const condensedToggle = ev.target.closest("[data-condensed-toggle]");
    if (condensedToggle) {
      opts.onToggleCondensed?.();
      return;
    }
  };
  itemsEl.onclick = onRunClick;
  if (pin) pin.onclick = onRunClick;

  if (!list) return;
  list.scrollTop = nearBottom ? list.scrollHeight : keep;
}

export function setQueue(queueBar, running) {
  if (!queueBar) return;
  if (!running) {
    queueBar.classList.remove("show");
    queueBar.replaceChildren();
    return;
  }
  queueBar.classList.add("show");
  queueBar.innerHTML =
    '<div class="run"><i></i><span>Agent is running; new messages will be queued.</span>' +
    '<button type="button" data-stop class="stop-gen">Stop</button></div>';
}

/** Shows or hides the pinned run card at once, from the page's own run state. */
export function setRunBusy(busy) {
  if (!lastRender) return;
  renderChat(lastRender.items, lastRender.itemsEl, lastRender.emptyEl, { ...lastRender.opts, busy: Boolean(busy) });
}

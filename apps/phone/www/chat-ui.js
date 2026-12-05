/** Agent-native chat thread renderer with program/model/effort/timestamp headers, markdown, tool cards, and live turn pulse. */
import { escalateButtonHtml, escalateTargetIndex } from "./escalate-ui.js";
import { formatElapsed, normalizeRunners, runCountLabel, runTitle } from "./run-card-model.js";
import { extractFailureSummary, failureCardHtml } from "./quick-chips.js";
import { bindLongPressCopy } from "./message-copy.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

function parseLegacyHeader(raw) {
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

function itemMeta(it) {
  if (it.body !== undefined || it.program) {
    return {
      program: it.program || "",
      model: it.model || "",
      effort: it.effort || "",
      time: it.time || "",
      body: it.body !== undefined ? it.body : it.t || "",
    };
  }
  const { parts, body } = parseLegacyHeader(it.t);
  let time = "";
  if (parts.length && /\d{1,2}:\d{2}/.test(parts[parts.length - 1])) time = parts.pop();
  const program = parts.shift() || "";
  let effort = "";
  if (parts.length && /^(low|medium|high|xhigh|max|savings|balanced|performance)$/i.test(parts[parts.length - 1])) {
    effort = parts.pop();
  }
  const model = parts.join(" · ");
  return { program, model, effort, time, body };
}

function progClass(program) {
  const p = String(program || "").toLowerCase();
  if (p.includes("antigravity")) return "p-ag";
  if (p.includes("claude")) return "p-claude";
  if (p.includes("pool") || p.includes("venice")) return "p-pool";
  return "p-cursor";
}

function renderMetaBar({ program, model, effort, time }) {
  if (!program && !model && !time) return "";
  const prog = program
    ? `<span class="mProg ${progClass(program)}"><i></i>${esc(program)}</span>`
    : "";
  const mod = model ? `<span class="mModel">${esc(model)}</span>` : "";
  const eff = effort ? `<span class="mEffort">${esc(effort)}</span>` : "";
  const tm = time ? `<span class="mTime">${esc(time)}</span>` : "";
  return `<div class="msgMeta">${prog}${mod}${eff}${tm}</div>`;
}

function inlineMd(src) {
  const codes = [];
  let s = esc(src).replace(/`([^`\n]+)`/g, (_, c) => {
    const idx = codes.push(`<code>${c}</code>`) - 1;
    return `\u0000C${idx}\u0000`;
  });
  s = s
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  return s.replace(/\u0000C(\d+)\u0000/g, (_, i) => codes[Number(i)] || "");
}

function renderAgentMarkdown(raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n");
  const blocks = [];
  const segmented = text.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const idx =
      blocks.push(
        `<pre class="agPre">${lang ? `<span class="agLang">${esc(lang)}</span>` : ""}<code>${esc(code.replace(/\n$/, ""))}</code></pre>`,
      ) - 1;
    return `\n\u0000B${idx}\u0000\n`;
  });
  const out = [];
  let list = null;
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.tag}>${list.items.join("")}</${list.tag}>`);
    list = null;
  };
  for (const line of segmented.split("\n")) {
    const slot = /^\u0000B(\d+)\u0000$/.exec(line.trim());
    if (slot) {
      flushList();
      out.push(blocks[Number(slot[1])] || "");
      continue;
    }
    if (!line.trim()) {
      flushList();
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      flushList();
      const lv = h[1].length;
      out.push(`<h${lv}>${inlineMd(h[2])}</h${lv}>`);
      continue;
    }
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    if (ul) {
      if (!list || list.tag !== "ul") {
        flushList();
        list = { tag: "ul", items: [] };
      }
      list.items.push(`<li>${inlineMd(ul[1])}</li>`);
      continue;
    }
    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (ol) {
      if (!list || list.tag !== "ol") {
        flushList();
        list = { tag: "ol", items: [] };
      }
      list.items.push(`<li>${inlineMd(ol[1])}</li>`);
      continue;
    }
    if (line.startsWith(">")) {
      flushList();
      out.push(`<blockquote>${inlineMd(line.replace(/^>\s?/, ""))}</blockquote>`);
      continue;
    }
    flushList();
    out.push(`<p>${inlineMd(line)}</p>`);
  }
  flushList();
  return out.join("");
}

function renderToolCard(meta) {
  const lines = String(meta.body || "").split(/\r?\n/);
  const head = lines[0] || "tool";
  const rest = lines.slice(1).join("\n").replace(/^→\s*/, "").trim();
  const isCmd = head.startsWith("$");
  const editMatch = /^(?:edit_file|write_file|Edit|Write|StrReplace)\s+(.+)$/i.exec(head);
  const exitMatch = /exit(?:ed with code)?\s+(-?\d+)/i.exec(rest);
  const exitBadge = exitMatch
    ? `<span class="tBadge ${exitMatch[1] === "0" ? "ok" : "err"}">${exitMatch[1] === "0" ? "✓ 0" : `✕ ${exitMatch[1]}`}</span>`
    : "";
  const icon = isCmd ? "$" : editMatch ? "✎" : "⚙";
  const fileAttr = editMatch ? ` data-open-file="${esc(editMatch[1].trim())}"` : "";
  const failCard = failureCardHtml(extractFailureSummary(rest));
  return `${renderMetaBar(meta)}<div class="toolCard${editMatch ? " is-edit" : ""}"${fileAttr}><div class="toolHead"><span class="tIcon">${icon}</span><span class="tCmd">${esc(head)}</span>${exitBadge}</div>${rest ? `<div class="toolOut">${esc(rest)}</div>` : ""}</div>${failCard}`;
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
    `\u0003${busy ? 1 : 0}\u0003${activity}\u0003${activeHint}\u0003${runners.map((r) => r.label).join("|")}\u0003${runStageText}`;
  if (itemsEl.dataset.sig === sig) return;
  itemsEl.dataset.sig = sig;
  const list = itemsEl.closest("#list");
  const nearBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 90;
  const keep = list ? list.scrollTop : 0;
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

  const escalateAt = opts.onEscalate ? escalateTargetIndex(items, busy) : -1;
  for (const [at, it] of (items || []).entries()) {
    const meta = itemMeta(it);
    const row = document.createElement("div");
    row.className = `msg ${it.k === "human" ? "human" : it.k === "tool" ? "tool-row" : "assistant-row"}`;
    if (it.k === "human") {
      row.innerHTML = `${renderMetaBar(meta)}<div class="bubble">${esc(meta.body)}</div>`;
    } else if (it.k === "tool") {
      row.innerHTML = renderToolCard(meta);
    } else {
      row.innerHTML = `${renderMetaBar(meta)}<div class="assistant assistantBody">${renderAgentMarkdown(meta.body)}</div>${at === escalateAt ? escalateButtonHtml() : ""}`;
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

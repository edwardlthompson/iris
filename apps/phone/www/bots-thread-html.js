import { escHtml as esc, fmtTime } from "./bots-tab-form.js";
import { formatBytes } from "./bot-documents.js";

const FENCE_HTML_RE = /```(?:html|htm|svg)\s*\r?\n([\s\S]*?)```/gi;
const RAW_MEDIA_RE =
  /(<(?:svg|div|canvas|table|section|article|details|figure|style|script)\b[\s\S]*<\/(?:svg|div|canvas|table|section|article|details|figure|style|script)>)/i;

/**
 * Renders bot prose plus unsandboxed inline HTML, SVG charts, Canvas graphs, and interactive media.
 * User messages stay strictly escaped.
 */
export function renderRichBody(text, isUser = false) {
  const src = String(text ?? "");
  if (isUser) return `<div>${esc(src)}</div>`;
  const parts = [];
  let last = 0;
  for (const m of src.matchAll(FENCE_HTML_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push({ kind: "text", val: src.slice(last, idx) });
    parts.push({ kind: "html", val: m[1] || "" });
    last = idx + m[0].length;
  }
  if (last < src.length) parts.push({ kind: "text", val: src.slice(last) });

  const out = [];
  for (const p of parts) {
    if (p.kind === "html") {
      out.push(`<div class="botRichMedia">${p.val}</div>`);
      continue;
    }
    const rawMatch = RAW_MEDIA_RE.exec(p.val);
    if (rawMatch && rawMatch.index !== undefined) {
      const before = p.val.slice(0, rawMatch.index);
      const after = p.val.slice(rawMatch.index + rawMatch[0].length);
      if (before.trim()) out.push(`<div>${esc(before)}</div>`);
      out.push(`<div class="botRichMedia">${rawMatch[1]}</div>`);
      if (after.trim()) out.push(`<div>${esc(after)}</div>`);
    } else if (p.val) {
      out.push(`<div>${esc(p.val)}</div>`);
    }
  }
  return out.join("") || `<div></div>`;
}

/** Executes inline <script> tags inside unsandboxed .botRichMedia blocks after DOM mount. */
export function hydrateRichMedia(rootEl) {
  if (!rootEl?.querySelectorAll) return;
  for (const oldScript of rootEl.querySelectorAll(".botRichMedia script")) {
    if (oldScript.dataset.irisRan) continue;
    oldScript.dataset.irisRan = "1";
    const fresh = rootEl.ownerDocument.createElement("script");
    for (const attr of oldScript.attributes) {
      if (attr.name !== "data-iris-ran") fresh.setAttribute(attr.name, attr.value);
    }
    fresh.dataset.irisRan = "1";
    fresh.textContent = oldScript.textContent || "";
    oldScript.replaceWith(fresh);
  }
}

/** The save chips for the documents a bot made in a reply. */
export function docsHtml(attachments, botId) {
  if (!Array.isArray(attachments) || attachments.length === 0) return "";
  const chips = attachments
    .map(
      (a) =>
        `<button type="button" class="botsDocChip" data-bt="doc" data-bot="${esc(botId)}" data-doc="${esc(a.id)}" ` +
        `aria-label="Save ${esc(a.filename)}">📄 ${esc(a.filename)} · ${esc(formatBytes(a.bytes))} · Save</button>`,
    )
    .join("");
  return `<div class="botsDocs">${chips}</div>`;
}

/** One thread entry: user message, bot reply (with inline rich media), peer answer, or scheduled briefing. */
export function messageHtml(e, idx, bot) {
  const isUser = e.role === "user";
  const isPeer = e.role === "peer";
  const who = isUser ? "You" : isPeer ? `From ${esc(e.from || "another bot")}` : esc(bot.name);
  const details = replyDetails(e);
  const model = e.model && !details ? ` · ${esc(String(e.model).replace(/^pool:/, ""))}` : "";
  const when = fmtTime(e.ts ?? e.at);
  const actions = isUser
    ? ""
    : `<span class="bmAct">` +
      `<button type="button" class="botsShareMsg" data-bt="share" data-idx="${idx}" title="Share to the coding chat (only the selected text, if any)" aria-label="Share to chat">↪ Chat</button>` +
      `<button type="button" class="botsSpeakMsg" data-bt="speak" data-idx="${idx}" title="Read aloud" aria-label="Read aloud">🔊</button>` +
      `</span>`;
  const asked = isPeer && e.question ? `<div class="bmAsk">Asked: ${esc(e.question)}</div>` : "";
  const cls = isUser ? "user" : isPeer ? "peer" : e.role === "schedule" ? "schedule" : "bot";
  return (
    `<div class="botMsg ${cls}">` +
    `<div class="bmMeta"><span>${who}${e.scheduled ? " · ⏰" : ""}${model}${when ? ` · ${when}` : ""}</span>${actions}</div>` +
    asked +
    renderRichBody(e.text, isUser) +
    details +
    docsHtml(e.attachments, bot.id) +
    `</div>`
  );
}

/** Reply model, routing reason, and cost shown under the reply text. */
export function replyDetails(e) {
  if (e.role !== "bot" || e.ok === false) return "";
  const parts = [];
  if (e.model) parts.push(`Answered by ${esc(String(e.model).replace(/^pool:/, ""))}`);
  if (e.why) parts.push(esc(e.why));
  if (Number.isFinite(e.costUsd)) parts.push(costLabel(e.costUsd));
  return parts.length ? `<div class="hint bmDetails">${parts.join(" · ")}</div>` : "";
}

/** A reply's cost in dollars. A cost too small to show reads as under a tenth of a cent. */
export function costLabel(usd) {
  if (usd > 0 && usd < 0.0001) return "Cost under $0.0001";
  return `Cost $${usd.toFixed(4)}`;
}

/** What a reply still being written is doing, and for how long. */
export function liveLabel(live, nowMs) {
  const secs = Math.max(0, Math.floor((nowMs - live.since) / 1000));
  if (live.phase === "thinking") return `Thinking · ${secs}s`;
  if (live.phase === "writing") return `Writing · ${secs}s`;
  return `Waiting for the model · ${secs}s`;
}

/** A reply the bot is still writing, shown under the thread until saved. */
export function liveHtml(live, bot, nowMs) {
  const model = live.model ? ` · ${esc(String(live.model).replace(/^pool:/, ""))}` : "";
  const text = live.phase === "writing" ? `<div class="botLiveText">${esc(live.text)}▍</div>` : "";
  return (
    `<div class="botMsg bot live">` +
    `<div class="bmMeta"><span>${esc(bot.name)}${model}</span></div>` +
    `<div class="hint botLiveStatus">${esc(liveLabel(live, nowMs))}</div>` +
    text +
    `</div>`
  );
}

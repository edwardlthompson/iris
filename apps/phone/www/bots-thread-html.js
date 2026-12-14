import { escHtml as esc, fmtTime } from "./bots-tab-form.js";
import { formatBytes } from "./bot-documents.js";
import { renderRichMarkdown } from "./rich-markdown.js";
import { renderStreamItem } from "./agent-stream.js";

const FENCE_HTML_RE = /```(?:html|htm|svg)\s*\r?\n([\s\S]*?)```/gi;
const RAW_MEDIA_RE =
  /(<(?:svg|div|canvas|table|section|article|details|figure|style|script)\b[\s\S]*<\/(?:svg|div|canvas|table|section|article|details|figure|style|script)>|<img\b[^>]*>)/i;
const MD_IMG_RE = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+)\)/gi;

function safeImageUrl(url) {
  const s = String(url ?? "").trim();
  if (/^(https?:\/\/|data:image\/)/i.test(s)) return s;
  return "";
}

const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+)/gi;

function linkifyEscaped(text) {
  let out = "";
  let last = 0;
  for (const m of String(text ?? "").matchAll(LINK_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out += esc(text.slice(last, idx));
    if (m[1] && m[2]) {
      const href = esc(m[2]);
      out += `<a class="botLink" href="${href}" target="_blank" rel="noopener noreferrer">${esc(m[1])}</a>`;
    } else if (m[3]) {
      let raw = m[3];
      let trail = "";
      while (/[.,;:!?]$/.test(raw)) {
        trail = raw.slice(-1) + trail;
        raw = raw.slice(0, -1);
      }
      const href = esc(raw);
      out += `<a class="botLink" href="${href}" target="_blank" rel="noopener noreferrer">${href}</a>${esc(trail)}`;
    }
    last = idx + m[0].length;
  }
  if (last < text.length) out += esc(text.slice(last));
  return out;
}

function renderTextWithImages(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(MD_IMG_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(`<div>${linkifyEscaped(text.slice(last, idx))}</div>`);
    const url = safeImageUrl(m[2]);
    if (url) {
      out.push(
        `<div class="botsImgCard"><img class="botsInlineImg" data-bt="img" src="${esc(url)}" alt="${esc(m[1] || "image")}" /></div>`,
      );
    }
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(`<div>${linkifyEscaped(text.slice(last))}</div>`);
  return out.join("");
}

/**
 * Renders bot prose as rich Markdown + unsandboxed inline HTML, SVG charts, Canvas graphs, and interactive media.
 * User messages stay strictly escaped.
 */
export function renderRichBody(text, isUser = false) {
  const src = String(text ?? "");
  if (isUser) return `<div>${esc(src)}</div>`;
  // Bot links carry botLink, so the desktop app opens them outside the webview (see bots-tab.js).
  const html = renderRichMarkdown(src, { allowExoticHtml: true });
  return html ? html.replace(/class="mdLink"/g, 'class="botLink"') : `<div></div>`;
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

/** The save chips (and inline previews for images) a bot made in a reply. */
export function docsHtml(attachments, botId, imageCache = null) {
  if (!Array.isArray(attachments) || attachments.length === 0) return "";
  const chips = attachments
    .map((a) => {
      const isImg = typeof a?.mime === "string" && a.mime.startsWith("image/");
      const chip =
        `<button type="button" class="botsDocChip" data-bt="doc" data-bot="${esc(botId)}" data-doc="${esc(a.id)}" ` +
        `aria-label="Save ${esc(a.filename)}">${isImg ? "🖼️" : "📄"} ${esc(a.filename)} · ${esc(formatBytes(a.bytes))} · Save</button>`;
      if (!isImg) return chip;
      const src = imageCache?.get(a.id);
      return (
        `<div class="botsImgCard">` +
        `<img class="botsInlineImg" data-bt="img" data-bot="${esc(botId)}" data-doc="${esc(a.id)}" alt="${esc(a.filename)}"${src ? ` src="${src}"` : ""} />` +
        chip +
        `</div>`
      );
    })
    .join("");
  return `<div class="botsDocs">${chips}</div>`;
}

/** One thread entry: user message, bot reply (with inline rich media), peer answer, or scheduled briefing. */
export function messageHtml(e, idx, bot, imageCache = null) {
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
    activityHtml(e.activity) +
    thinkingHtml(e.thinking, { label: "Thought process" }) +
    renderRichBody(e.text, isUser) +
    details +
    docsHtml(e.attachments, bot.id, imageCache) +
    `</div>`
  );
}

/**
 * The turn's feed lines above the reply: the route note, the text sent, each session started, and the turn-complete
 * line. Drawn by the same renderer the coding chat feed uses, so the two read alike.
 */
export function activityHtml(items) {
  if (!Array.isArray(items) || !items.length) return "";
  return `<div class="bmFeed">${items.map((it, i) => renderStreamItem({ ...it, id: `a${i}` })).join("")}</div>`;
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

/**
 * The model's reasoning as a collapsible block. A reply being written opens it, so the reasoning streams in view;
 * a saved reply keeps it shut until the reader opens it. Empty reasoning gives no block.
 */
export function thinkingHtml(thinking, { open = false, label = "Thinking" } = {}) {
  const text = String(thinking ?? "");
  if (!text) return "";
  return (
    `<details class="botThink"${open ? " open" : ""}>` +
    `<summary>${esc(label)}</summary>` +
    `<div class="botThinkText">${esc(text)}</div>` +
    `</details>`
  );
}

/** A reply the bot is still writing, shown under the thread until saved. */
export function liveHtml(live, bot, nowMs) {
  const model = live.model ? ` · ${esc(String(live.model).replace(/^pool:/, ""))}` : "";
  const text = live.phase === "writing" ? `<div class="botLiveText">${esc(live.text)}▍</div>` : "";
  return (
    `<div class="botMsg bot live">` +
    `<div class="bmMeta"><span>${esc(bot.name)}${model}</span></div>` +
    `<div class="hint botLiveStatus">${esc(liveLabel(live, nowMs))}</div>` +
    thinkingHtml(live.thinking, { open: true, label: "Thinking" }) +
    text +
    `</div>`
  );
}

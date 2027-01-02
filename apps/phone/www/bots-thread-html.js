import { escHtml as esc, fmtTime } from "./bots-tab-form.js";
import { formatBytes } from "./bot-documents.js";
import { renderRichMarkdown } from "./rich-markdown.js";
import { extractOpenUIBlocks } from "./openui-island.js";
import { isLoopbackUrl } from "./link-guard.js";
import { durationLabel, stampHtml } from "./run-time.js";
import { renderStreamItem } from "./agent-stream.js";
import { kitchenCardsHtml, stripRecipeFences } from "./bots-kitchen.js";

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
    if (isLoopbackUrl(m[2] || m[3])) {
      out += esc(m[0]);
    } else if (m[1] && m[2]) {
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

/** Wrap active HTML blocks (<script, <iframe, <style, <form) in a sandboxed iframe using balanced <div> depth scanning (X-020). */
export function sandboxBotHtml(html) {
  const src = String(html ?? "");
  const openTag = '<div class="botRichMedia">';
  let out = "";
  let pos = 0;
  while (pos < src.length) {
    const start = src.indexOf(openTag, pos);
    if (start < 0) {
      out += src.slice(pos);
      break;
    }
    out += src.slice(pos, start);
    const bodyStart = start + openTag.length;
    let depth = 1;
    let i = bodyStart;
    while (i < src.length && depth > 0) {
      const nextOpen = src.indexOf("<div", i);
      const nextClose = src.indexOf("</div>", i);
      if (nextClose < 0) {
        i = src.length;
        break;
      }
      if (nextOpen >= 0 && nextOpen < nextClose) {
        depth += 1;
        i = nextOpen + 4;
      } else {
        depth -= 1;
        if (depth === 0) {
          const inner = src.slice(bodyStart, nextClose);
          if (
            !/<(script|iframe|form|style|object|embed|base|meta)\b|\bon[a-z]+\s*=|\bsrcdoc\s*=|javascript:|data\s*:\s*text\/html/i.test(
              inner,
            )
          ) {
            out += `${openTag}${inner}</div>`;
          } else {
            const doc = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:8px;font-family:system-ui,sans-serif;color:#111}</style></head><body>${inner}</body></html>`;
            out += `${openTag}<iframe class="botHtmlSandbox" sandbox="allow-scripts" referrerpolicy="no-referrer" style="width:100%;min-height:220px;border:1px solid var(--border,#334);border-radius:8px;background:#fff" srcdoc="${esc(doc)}"></iframe></div>`;
          }
          i = nextClose + 6;
          break;
        }
        i = nextClose + 6;
      }
    }
    pos = i;
  }
  return out;
}

/** Parse ```iris-form fenced JSON blocks into interactive validated HTML form cards (B-045). */
export function renderIrisForms(text) {
  const src = String(text ?? "");
  return src.replace(/```iris-form\s*\r?\n([\s\S]*?)```/gi, (match, rawJson) => {
    try {
      const spec = JSON.parse(rawJson);
      const fields = Array.isArray(spec?.fields) ? spec.fields : [];
      if (!fields.length) return match;
      const rows = fields
        .map((f) => {
          const name = esc(f.name || "field");
          const label = esc(f.label || f.name || "Field");
          const req = f.required ? " required" : "";
          if (f.type === "select" && Array.isArray(f.options)) {
            const opts = f.options
              .map((o) => `<option value="${esc(o)}">${esc(o)}</option>`)
              .join("");
            return `<label style="display:grid;gap:3px;font-size:12px">${label}<select name="${name}" class="uxInput"${req}>${opts}</select></label>`;
          }
          if (f.type === "checkbox") {
            return `<label style="display:flex;gap:6px;align-items:center;font-size:12px"><input type="checkbox" name="${name}"> ${label}</label>`;
          }
          const type = f.type === "date" || f.type === "number" ? f.type : "text";
          return `<label style="display:grid;gap:3px;font-size:12px">${label}<input type="${type}" name="${name}" class="uxInput" placeholder="${esc(f.placeholder || "")}"${req}></label>`;
        })
        .join("");
      return `<form class="irisFormCard" data-form-title="${esc(spec.title || "Form")}" style="border:1px solid var(--border,#334);border-radius:10px;padding:10px;margin:8px 0;display:grid;gap:8px"><strong>${esc(spec.title || "Details")}</strong>${rows}<button type="submit" class="opt">${esc(spec.submitLabel || "Submit")}</button></form>`;
    } catch {
      return match;
    }
  });
}

/**
 * Renders bot prose as rich Markdown + sandboxed HTML frames, SVG charts, and interactive media.
 * User messages stay strictly escaped.
 */
export function renderRichBody(text, isUser = false) {
  const src = String(text ?? "");
  if (isUser) return `<div>${esc(src)}</div>`;
  // Extract iris-form and openui blocks before markdown escaping so interactive cards stay live & safe.
  const forms = [];
  const openuiSlots = [];
  const withOpenui = extractOpenUIBlocks(stripRecipeFences(src), (code) => {
    const idx = openuiSlots.push(`<div class="openuiSlot" data-openui-src="${esc(code)}"></div>`) - 1;
    return `%%OPENUISLOT_${idx}%%`;
  });
  const stripped = withOpenui.replace(/```iris-form\s*\r?\n[\s\S]*?```/gi, (m) => {
    const idx = forms.push(renderIrisForms(m)) - 1;
    return `%%IRISFORM_${idx}%%`;
  });
  // Bot links carry botLink, so the desktop app opens them outside the webview (see bots-tab.js).
  const html = renderRichMarkdown(stripped, { allowExoticHtml: true });
  if (!html) return `<div></div>`;
  return sandboxBotHtml(html)
    .replace(/class="mdLink"/g, 'class="botLink"')
    .replace(/%%IRISFORM_(\d+)%%/g, (_, i) => forms[Number(i)] || "")
    .replace(/%%OPENUISLOT_(\d+)%%/g, (_, i) => openuiSlots[Number(i)] || "");
}

/** No-op: bot HTML blocks are sandboxed in <iframe sandbox="allow-scripts"> rather than executed inline. */
export function hydrateRichMedia(rootEl) {
  if (!rootEl?.querySelectorAll) return;
  for (const media of rootEl.querySelectorAll(".botRichMedia")) {
    if (media.querySelector("iframe.botHtmlSandbox")) continue;
    const hasActive = media.querySelector("script, iframe, form");
    if (!hasActive) continue;
    const inner = media.innerHTML;
    const doc = `<!doctype html><html><head><meta charset="utf-8"></head><body>${inner}</body></html>`;
    media.innerHTML = `<iframe class="botHtmlSandbox" sandbox="allow-scripts" referrerpolicy="no-referrer" style="width:100%;min-height:220px;border:1px solid var(--border,#334);border-radius:8px;background:#fff" srcdoc="${esc(doc)}"></iframe>`;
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

/** Finds the user prompt right before reply `idx` so Regenerate can re-run it cleanly. */
export function precedingUserPrompt(entries, idx) {
  if (!Array.isArray(entries)) return "";
  for (let i = Math.min(idx - 1, entries.length - 1); i >= 0; i -= 1) {
    if (entries[i]?.role === "user" && typeof entries[i].text === "string") {
      return entries[i].text.replace(/\n\[\d+ images? attached\]$/, "").trim();
    }
  }
  return "";
}

export const BOT_FOLLOW_UP_CHIPS = [
  { label: "Simplify", prompt: "Simplify that explanation into concise bullet points." },
  { label: "Deeper", prompt: "Go deeper into the edge cases, trade-offs, and details." },
  { label: "Verify", prompt: "Double-check every claim and verify the facts." },
];

export function botFollowUpChipsHtml() {
  return (
    `<div class="followUpRow">` +
    BOT_FOLLOW_UP_CHIPS.map(
      (c) =>
        `<button type="button" class="followChip" data-bt="followup" data-prompt="${esc(c.prompt)}">${esc(c.label)}</button>`,
    ).join("") +
    `</div>`
  );
}

export function firstUnseenIndex(entries, seenAt) {
  const cutoff = Number(seenAt || 0);
  if (!cutoff || !Array.isArray(entries)) return -1;
  return entries.findIndex((e) => Number(e?.ts ?? e?.at ?? 0) > cutoff);
}

export function unseenDividerHtml() {
  return `<div class="chatNewLine" role="separator" aria-label="New since last read"><span>New</span></div>`;
}

export function extractTemplateVars(text) {
  const seen = new Set();
  for (const m of String(text ?? "").matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)) {
    seen.add(m[1]);
  }
  return [...seen];
}

export function fillTemplateVars(text, values = {}) {
  return String(text ?? "").replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, k) =>
    values[k] !== undefined ? String(values[k]) : `{{${k}}}`,
  );
}

export function formatBotThreadMarkdown(bot, entries) {
  const title = String(bot?.name || "Bot").trim() || "Bot";
  const lines = [`# ${title}`, ""];
  for (const e of entries || []) {
    const who =
      e.role === "user"
        ? "You"
        : e.role === "peer"
          ? `From ${e.from || "another bot"}`
          : title;
    const when = fmtTime(e.ts ?? e.at);
    const model = e.model ? ` · ${String(e.model).replace(/^pool:/, "")}` : "";
    lines.push(`## ${who}${model}${when ? ` (${when})` : ""}`, "", String(e.text ?? ""), "");
  }
  return lines.join("\n");
}

/** Derive a clean human title from rendered chart/table/OpenUI content for timestamped export file names. */
export function deriveExportTitle(entry, bot = null, svg = "") {
  const svgSrc = String(svg || "");
  if (svgSrc) {
    const svgTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(svgSrc)?.[1]?.trim();
    if (svgTitle) return svgTitle.replace(/\s+/g, " ").slice(0, 64);
    const aria = /aria-label=["']([^"']+)["']/i.exec(svgSrc)?.[1]?.trim();
    if (aria && !/^bar chart$/i.test(aria)) return aria.slice(0, 64);
    const firstText = /<text\b[^>]*>([\s\S]*?)<\/text>/i.exec(svgSrc)?.[1]?.replace(/<[^>]+>/g, "").trim();
    if (firstText && firstText.length >= 3 && !/^\d/.test(firstText)) return firstText.replace(/\s+/g, " ").slice(0, 64);
  }
  const text = String(entry?.text ?? "");
  const cardTitle = /\b(?:Card|BarChart)\(\s*"([^"]{3,64})"/.exec(text)?.[1]?.trim();
  if (cardTitle) return cardTitle;
  const mdHead = /^#{1,3}\s+(.{3,64})$/m.exec(text)?.[1]?.trim();
  if (mdHead) return mdHead;
  return String(bot?.name || "Iris Export").trim().slice(0, 64) || "Iris Export";
}

/** Choose tailored one-tap export formats based on the media in a bot reply (charts, tables, OpenUI). */
export function detectExportFormats(text) {
  const s = String(text ?? "");
  const hasChart = /<svg\b|```svg\b|\bBarChart\s*\(/i.test(s);
  const hasTable = /<table\b|\bTable\s*\(|^\|.+\|\s*\r?\n\|[\s|:-]+\|/im.test(s);
  const hasOpenUi = /```openui\b/i.test(s);
  if (hasChart) return ["png", "svg", "pdf", "pptx", "xlsx"];
  if (hasTable) return ["xlsx", "csv", "pdf", "pptx"];
  if (hasOpenUi) return ["pdf", "pptx"];
  return [];
}

const EXPORT_BTN_LABEL = {
  png: "PNG",
  svg: "SVG",
  pdf: "PDF",
  pptx: "PPTX",
  xlsx: "Excel",
  csv: "CSV",
};

function mediaExportStripHtml(text, idx) {
  const fmts = detectExportFormats(text);
  if (!fmts.length) return "";
  const btns = fmts
    .map(
      (f) =>
        `<button type="button" class="botMediaExpBtn" data-bt="quickExport" data-fmt="${f}" data-idx="${idx}" ` +
        `title="Export as ${EXPORT_BTN_LABEL[f] || f.toUpperCase()}">${EXPORT_BTN_LABEL[f] || f.toUpperCase()}</button>`,
    )
    .join("");
  return `<div class="botMediaExport" data-media-export><span class="botMediaExpLbl">Save / Export:</span>${btns}</div>`;
}

/** One thread entry: user message, bot reply (with inline rich media), peer answer, or scheduled briefing. */
export function messageHtml(e, idx, bot, imageCache = null, opts = {}) {
  const isUser = e.role === "user";
  const isPeer = e.role === "peer";
  const who = isUser ? "You" : isPeer ? `From ${esc(e.from || "another bot")}` : esc(bot.name);
  const details = replyDetails(e);
  const model = e.model && !details ? ` · ${esc(String(e.model).replace(/^pool:/, ""))}` : "";
  const took = durationLabel(e.durationMs ?? e.elapsedMs ?? e.ms);
  const when = stampHtml(e.ts ?? e.at) + (took ? ` · took ${took}` : "");
  const regenBtn =
    e.role === "bot"
      ? `<button type="button" class="botsRegenMsg" data-bt="regen" data-idx="${idx}" title="Regenerate this reply" aria-label="Regenerate reply">↻</button>`
      : "";
  const thumbBtns =
    e.role === "bot"
      ? `<button type="button" class="botsThumbMsg${e.vote === "up" ? " on" : ""}" data-bt="thumb" data-vote="up" data-idx="${idx}" aria-pressed="${e.vote === "up" ? "true" : "false"}" title="Thumbs up" aria-label="Thumbs up">👍</button>` +
        `<button type="button" class="botsThumbMsg${e.vote === "down" ? " on" : ""}" data-bt="thumb" data-vote="down" data-idx="${idx}" aria-pressed="${e.vote === "down" ? "true" : "false"}" title="Thumbs down" aria-label="Thumbs down">👎</button>`
      : "";
  const retryModelBtn =
    e.role === "bot"
      ? `<button type="button" class="botsRetryModelMsg" data-bt="retryModel" data-idx="${idx}" title="Retry with another model" aria-label="Retry with another model">⇄</button>`
      : "";
  const branchBtn =
    e.role === "bot"
      ? `<button type="button" class="botsBranchMsg" data-bt="branchBot" data-idx="${idx}" title="Branch thread from here" aria-label="Branch from here">🌿</button>`
      : "";
  const actions = isUser
    ? `<span class="bmAct"><button type="button" class="botsEditMsg" data-bt="editMsg" data-idx="${idx}" title="Edit and resend" aria-label="Edit message">✎</button></span>`
    : `<span class="bmAct">` +
      regenBtn +
      retryModelBtn +
      branchBtn +
      thumbBtns +
      `<button type="button" class="botsCopyMsg" data-bt="copy" data-idx="${idx}" title="Copy reply" aria-label="Copy reply">📋</button>` +
      `<button type="button" class="botsExportMsg" data-bt="exportReply" data-idx="${idx}" title="Export reply (PDF, DOCX, XLSX, CSV)" aria-label="Export reply">⤓</button>` +
      `<button type="button" class="botsShareMsg" data-bt="share" data-idx="${idx}" title="Share to the coding chat (only the selected text, if any)" aria-label="Share to chat">↪ Chat</button>` +
      `<button type="button" class="botsSpeakMsg" data-bt="speak" data-idx="${idx}" title="Read aloud" aria-label="Read aloud">🔊</button>` +
      `</span>`;
  const asked = isPeer && e.question ? `<div class="bmAsk">Asked: ${esc(e.question)}</div>` : "";
  const cls = isUser ? "user" : isPeer ? "peer" : e.role === "schedule" ? "schedule" : "bot";
  const followUps = opts?.isLatestBot && e.role === "bot" && e.ok !== false ? botFollowUpChipsHtml() : "";
  const isCapHit =
    e.heldByBudget === true ||
    /\bheld by budget\b|reached its \$[\d.]+\s+monthly spend cap/i.test(String(e.text ?? ""));
  const capBanner = isCapHit
    ? `<div class="botCapHit" data-cap-hit="1"><strong>held by budget</strong> — ${esc(e.budgetReason || e.text || "Monthly spend cap reached.")} <button type="button" class="botsBtn" data-bt="raiseCap" data-id="${esc(bot.id)}">Raise</button></div>`
    : "";
  const helpBanner = isUser || e.role === "peer" ? "" : capabilityHelpBannerHtml(e.text, bot);
  return (
    `<div class="botMsg ${cls}" data-idx="${idx}">` +
    `<div class="bmMeta"><span>${who}${e.scheduled ? " · ⏰" : ""}${model}${when ? ` · ${when}` : ""}</span>${actions}</div>` +
    asked +
    capBanner +
    helpBanner +
    activityHtml(e.activity) +
    thinkingHtml(e.thinking, { label: "Thought process" }) +
    (isCapHit && !e.budgetReason ? "" : renderRichBody(e.text, isUser)) +
    (isUser ? "" : kitchenCardsHtml(e.text, idx)) +
    (isUser ? "" : mediaExportStripHtml(e.text, idx)) +
    details +
    docsHtml(e.attachments, bot.id, imageCache) +
    followUps +
    `</div>`
  );
}

/**
 * Show a plain-English setting guide and one-tap shortcut when a bot reply reports a permission/capability limit,
 * so users never have to hunt through menus to unlock a bot.
 */
export function capabilityHelpBannerHtml(text, bot) {
  if (!bot?.id) return "";
  const s = String(text ?? "");
  let hint = "";
  if (
    /\b(?:write|edit|bash|shell)(?:\s+(?:and|or|,)\s+(?:write|edit|bash|shell)|\s+tool)?\s+(?:is|are|was|were)\s+(?:both\s+|all\s+)?(?:blocked|denied|disabled)\b|\b(?:can'?t|cannot|couldn'?t)\s+(?:delete|edit|modify|run\s+commands?|write\s+to\s+the\s+repo)\b|\bin\s+plan\s+mode\b/i.test(
      s,
    )
  ) {
    hint =
      bot.mode === "repo"
        ? "Permission needed: open Bot Settings → 🛡️ Approval → Auto or Turbo to allow edits/commands."
        : "Need direct file delete, repo edits, or shell commands? Open Bot Settings → 🛠️ Mode → Repo Agent and set 🛡️ Approval → Auto or Turbo.";
  } else if (/\bweb\s+search\s+(?:is\s+)?(?:off|disabled|unavailable)\b/i.test(s)) {
    hint = "Web search is off for this bot: open Bot Settings → 🌐 Web search → On.";
  } else if (/\blocal[- ]only\b.*(?:no|cannot|disabled|blocked)/i.test(s)) {
    hint = "This bot is locked to local models: open Bot Settings to allow cloud models if needed.";
  }
  if (!hint) return "";
  return (
    `<div class="botCapHit" data-cap-help="1">` +
    `${esc(hint)} ` +
    `<button type="button" class="botsBtn" data-bt="editId" data-id="${esc(bot.id)}">⚙ Open Bot Settings</button>` +
    `</div>`
  );
}

/**
 * The turn's feed lines above the reply: the route note, the text sent, each session started, and the turn-complete
 * line. Drawn by the same renderer the coding chat feed uses, so the two read alike.
 */
export function activityHtml(items, { open = false } = {}) {
  if (!Array.isArray(items) || !items.length) return "";
  return (
    `<details class="botThink"${open ? " open" : ""}>` +
    `<summary>Live output (${items.length} step${items.length === 1 ? "" : "s"})</summary>` +
    `<div class="bmFeed">${items.map((it, i) => renderStreamItem({ ...it, id: `a${i}` })).join("")}</div>` +
    `</details>`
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
  const text = live.phase === "writing" ? `<div class="botLiveText">${renderRichBody(live.text, false)}<span class="botCursor">▍</span></div>` : "";
  return (
    `<div class="botMsg bot live">` +
    `<div class="bmMeta"><span>${esc(bot.name)}${model}</span><button type="button" class="botsStopBtn" data-bt="stop" aria-label="Stop reply">Stop</button></div>` +
    `<div class="hint botLiveStatus">${esc(liveLabel(live, nowMs))}</div>` +
    activityHtml(live.activity, { open: true }) +
    thinkingHtml(live.thinking, { open: true, label: "Thinking" }) +
    text +
    `</div>`
  );
}

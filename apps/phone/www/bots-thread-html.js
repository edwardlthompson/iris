import { escHtml as esc, fmtTime } from "./bots-tab-form.js";
import { formatBytes } from "./bot-documents.js";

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

/**
 * One thread entry: the user's message, the bot's reply, a peer bot's answer, or a scheduled briefing. Peer answers
 * say who gave them and what was asked. Replies keep the reply actions (share, read aloud).
 */
export function messageHtml(e, idx, bot) {
  const isUser = e.role === "user";
  const isPeer = e.role === "peer";
  const who = isUser ? "You" : isPeer ? `From ${esc(e.from || "another bot")}` : esc(bot.name);
  // A bot reply's model sits under its text, with why it was picked and what it cost. Other entries keep it in the header.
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
    `<div>${esc(e.text)}</div>` +
    details +
    docsHtml(e.attachments, bot.id) +
    `</div>`
  );
}

/**
 * What a bot reply says about itself, shown under its text: the model that answered, why the router picked it, and
 * what it cost. A part the host did not record is left out, and a failed reply shows nothing.
 */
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

/** What a reply still being written is doing, and for how long: waiting for the model, thinking, or writing. */
export function liveLabel(live, nowMs) {
  const secs = Math.max(0, Math.floor((nowMs - live.since) / 1000));
  if (live.phase === "thinking") return `Thinking · ${secs}s`;
  if (live.phase === "writing") return `Writing · ${secs}s`;
  return `Waiting for the model · ${secs}s`;
}

/**
 * A reply the bot is still writing, shown under the thread until it is saved. It shows the text so far and no reply
 * actions, since the reply is not final. Its status line is refreshed once a second while it shows.
 */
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

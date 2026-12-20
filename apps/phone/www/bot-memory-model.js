/**
 * The phone's bot memory viewer (A-065). The host keeps each bot's memory as lines in its own file. The phone asks with
 * bot_memory_list and deletes a line with bot_memory_delete; the host answers each with bot_memory { botId, lines }.
 * A line's index is its place in that list, so the Delete control carries the index the host gave.
 */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A bot id the phone will send: letters, digits, dot, underscore and dash, up to 80 characters. */
const SAFE_ID = /^[\w.-]{1,80}$/;

/** The message that asks the host for a bot's memory lines. A bot id that is not safe gives null. */
export function botMemoryListMessage(botId) {
  const id = String(botId ?? "");
  return SAFE_ID.test(id) ? { type: "bot_memory_list", botId: id } : null;
}

/** The message that deletes one memory line by its index. Null for an unsafe id or an index that is not a whole number from zero. */
export function botMemoryDeleteMessage(botId, index) {
  const id = String(botId ?? "");
  if (!SAFE_ID.test(id) || !Number.isInteger(index) || index < 0) return null;
  return { type: "bot_memory_delete", botId: id, index };
}

/** The chooser: one button per bot, to see what it remembers. Bots with an unsafe id are left out. */
export function botMemoryChooserHtml(bots = []) {
  const list = (Array.isArray(bots) ? bots : []).filter((b) => SAFE_ID.test(String(b?.id ?? "")));
  const rows = list.length
    ? list
        .map(
          (b) =>
            `<button type="button" class="opt" data-bm-bot="${esc(b.id)}"><span class="lbl">${esc(b.name || b.id)}</span></button>`,
        )
        .join("")
    : `<p class="hint">No bots yet.</p>`;
  return `<h3>Bot memory</h3><p class="hint">Choose a bot to see what it remembers.</p>${rows}<button type="button" class="opt" data-close><span class="lbl">Close</span></button>`;
}

/** The sheet that lists a bot's memory lines, each with a Delete control. Lines are not dropped, so each index stays the host's. */
export function botMemorySheetHtml({ botId, botName, lines = [] } = {}) {
  const name = esc(botName || botId || "bot");
  const items = Array.isArray(lines) ? lines : [];
  const body = items.length
    ? items
        .map((raw, i) => {
          const text = String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
          return `<div class="setGuide uxSplitRow" style="white-space:pre-wrap"><span>${esc(text)}</span><button type="button" class="opt uxInlineBtn" data-bm-del="${i}">Delete</button></div>`;
        })
        .join("")
    : `<p class="hint">No memory saved for this bot yet.</p>`;
  return `<h3>Memory: ${name}</h3>${body}<button type="button" class="opt" data-close><span class="lbl">Close</span></button>`;
}

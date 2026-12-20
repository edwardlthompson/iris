/**
 * The phone's per-bot secrets sheet (A-085). The host keeps a bot's sign-in secrets encrypted, per origin. The phone asks
 * with bot_secrets_list and gets bot_secrets { botId, origins: [{ origin, fields: [names] }] }. The host never sends a
 * value back, so this sheet shows origins and field names only. A value is typed once, into the add form, and sent with
 * bot_secret_save. Nothing here writes a value into the page.
 */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A bot id the phone will send: letters, digits, dot, underscore and dash, up to 80 characters. */
const SAFE_ID = /^[\w.-]{1,80}$/;
/** The three fields a bot secret can hold, as the host names them. */
const SECRET_FIELDS = ["username", "password", "token"];
/** The longest value the phone sends for one field. */
const MAX_VALUE = 500;

/**
 * An origin the phone will send: http or https, a host, and an optional port. A bare host gets https in front.
 * Returns the normalized origin, or null.
 */
function normalizeOrigin(raw) {
  const typed = String(raw ?? "").trim();
  if (!typed) return null;
  const withScheme = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  return /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(withScheme) ? withScheme : null;
}

/** The message that asks the host for a bot's saved origins and their field names. */
export function botSecretsListMessage(botId) {
  const id = String(botId ?? "");
  return SAFE_ID.test(id) ? { type: "bot_secrets_list", botId: id } : null;
}

/**
 * The message that saves a secret for one origin. Only username, password and token are kept, and only those with text.
 * Null when the bot id or origin is not valid, when no field has text, or when a value is longer than MAX_VALUE.
 */
export function botSecretSaveMessage(botId, origin, fields = {}) {
  const id = String(botId ?? "");
  const url = normalizeOrigin(origin);
  if (!SAFE_ID.test(id) || !url) return null;
  const kept = {};
  for (const key of SECRET_FIELDS) {
    const value = fields?.[key];
    if (value === undefined || value === null) continue;
    const text = String(value);
    if (text.trim() === "") continue;
    if (text.length > MAX_VALUE) return null;
    kept[key] = text;
  }
  if (Object.keys(kept).length === 0) return null;
  return { type: "bot_secret_save", botId: id, origin: url, fields: kept };
}

/** The message that deletes every secret saved for one origin. Null for an invalid bot id or origin. */
export function botSecretDeleteMessage(botId, origin) {
  const id = String(botId ?? "");
  const url = normalizeOrigin(origin);
  if (!SAFE_ID.test(id) || !url) return null;
  return { type: "bot_secret_delete", botId: id, origin: url };
}

/** The chooser: one button per bot, to see its saved secrets. Bots with an unsafe id are left out. */
export function botSecretsChooserHtml(bots = []) {
  const list = (Array.isArray(bots) ? bots : []).filter((b) => SAFE_ID.test(String(b?.id ?? "")));
  const rows = list.length
    ? list
        .map(
          (b) =>
            `<button type="button" class="opt" data-bs-bot="${esc(b.id)}"><span class="lbl">${esc(b.name || b.id)}</span></button>`,
        )
        .join("")
    : `<p class="hint">No bots yet.</p>`;
  return `<h3>Bot secrets</h3><p class="hint">Choose a bot. Values are never shown, only the names of the saved fields.</p>${rows}<button type="button" class="opt" data-close><span class="lbl">Close</span></button>`;
}

/**
 * The sheet for one bot: each origin with the names of its saved fields and a Delete control, then the add form.
 * The form is the only place a value is typed. No value is ever written into the page.
 */
export function botSecretsSheetHtml({ botId, botName, origins = [] } = {}) {
  const name = esc(botName || botId || "bot");
  const list = Array.isArray(origins) ? origins : [];
  const rows = list.length
    ? list
        .map((entry, i) => {
          const names = Array.isArray(entry?.fields) ? entry.fields.map((f) => esc(f)).join(", ") : "";
          return `<div class="setGuide uxSplitRow" style="white-space:pre-wrap"><span>${esc(entry?.origin)}<br><small>saved: ${names || "nothing"}</small></span><button type="button" class="opt uxInlineBtn" data-bs-del="${i}">Delete</button></div>`;
        })
        .join("")
    : `<p class="hint">No secrets saved for this bot yet.</p>`;
  const form =
    `<div class="setGuide">` +
    `<label>Origin<input type="text" data-bs-origin autocomplete="off" autocapitalize="off" placeholder="example.com"></label>` +
    `<label>Username<input type="text" data-bs-user autocomplete="off" autocapitalize="off"></label>` +
    `<label>Password<input type="password" data-bs-pass autocomplete="new-password"></label>` +
    `<label>Token<input type="password" data-bs-token autocomplete="off"></label>` +
    `<button type="button" class="opt" data-bs-save><span class="lbl">Save secret</span></button>` +
    `</div>`;
  return `<h3>Secrets: ${name}</h3>${rows}${form}<button type="button" class="opt" data-close><span class="lbl">Close</span></button>`;
}

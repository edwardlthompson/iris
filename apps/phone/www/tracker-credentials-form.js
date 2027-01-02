/**
 * Tracker credentials form (FU-03): the Jira, Linear and Slack secrets that the tracker routines read. The form shows
 * whether each source is set, never a saved token. A blank secret field keeps the saved value, and Remove clears a
 * source. These helpers are pure, so the Connectors sheet in boot.js only wires the buttons.
 */
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const TRACKER_SOURCES = ["jira", "linear", "slack"];

const FIELDS = {
  jira: ["baseUrl", "email", "apiToken", "jql"],
  linear: ["apiKey"],
  slack: ["botToken", "channel"],
};

/** The status lines for the sheet, from a tracker_credentials_status_result. Never a token. */
export function trackerStatusLines(status) {
  const s = status || {};
  return [
    s.jira?.configured ? `Jira: set (${s.jira.baseUrl || "site saved"})` : "Jira: not set",
    s.linear?.configured ? "Linear: set" : "Linear: not set",
    s.slack?.configured ? `Slack: set (channel ${s.slack.channel || "saved"})` : "Slack: not set",
  ];
}

function field(name, label, { secret = false, value = "", placeholder = "" } = {}) {
  const type = secret ? "password" : "text";
  const shown = secret ? "" : ` value="${esc(value)}"`;
  const hint = placeholder ? ` placeholder="${esc(placeholder)}"` : "";
  return `<label class="hint">${esc(label)}<input type="${type}" data-tc-field="${esc(name)}" autocomplete="off"${shown}${hint} /></label>`;
}

function buttons(source) {
  return (
    `<div style="display:flex;gap:6px;margin:6px 0">` +
    `<button type="button" class="opt" data-tc-save="${source}">Save ${source}</button>` +
    `<button type="button" class="opt" data-tc-clear="${source}">Remove</button>` +
    `</div>`
  );
}

/** The form body. Secret inputs start empty; a site or channel already saved is shown, since it is not secret. */
export function trackerCredentialsHtml(status) {
  const s = status || {};
  const lines = trackerStatusLines(status)
    .map((line) => `<div class="hint">${esc(line)}</div>`)
    .join("");
  return (
    `<h4>Tracker credentials</h4>${lines}` +
    `<div data-tc-source="jira"><b>Jira</b>` +
    field("baseUrl", "Site (https://)", { value: s.jira?.baseUrl || "", placeholder: "https://your-team.atlassian.net" }) +
    field("email", "Account email") +
    field("apiToken", "API token (blank keeps the saved one)", { secret: true }) +
    field("jql", "JQL (optional)") +
    buttons("jira") +
    `</div>` +
    `<div data-tc-source="linear"><b>Linear</b>` +
    field("apiKey", "API key (blank keeps the saved one)", { secret: true }) +
    buttons("linear") +
    `</div>` +
    `<div data-tc-source="slack"><b>Slack</b>` +
    field("botToken", "Bot token xoxb- (blank keeps the saved one)", { secret: true }) +
    field("channel", "Channel ID (starts with C, G or D)", { value: s.slack?.channel || "" }) +
    buttons("slack") +
    `</div>`
  );
}

/** The message a save or a remove sends. `read(name)` returns the typed value of one field. */
export function trackerCredentialsMessage(source, read, { clear = false } = {}) {
  if (!TRACKER_SOURCES.includes(source)) return null;
  if (clear) return { type: "tracker_credentials_save", source, clear: true };
  const fields = {};
  for (const name of FIELDS[source]) fields[name] = String(read(name) ?? "");
  return { type: "tracker_credentials_save", source, fields };
}

/** One line for the sheet after a save. Errors come from the host, which never echoes a secret. */
export function trackerSaveResultText(msg) {
  return msg?.ok ? "Tracker credentials saved." : String(msg?.error || "Tracker credentials were not saved.");
}

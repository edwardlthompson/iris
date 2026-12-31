/**
 * The PC's Devices sheet: the live pairing code, the phones waiting for Allow, and each paired device with Remove.
 * Every line is built with textContent, so a label that a phone sent can never run as markup.
 */
import { formatCountdown, timeAgo } from "./devices-model.js";

/** How long a first tap on Remove stays armed, so a second tap removes the device. */
const CONFIRM_MS = 5000;

/** The device whose Remove is armed, kept across the two-second refreshes that rebuild the list. */
let armedRemove = null;

/** The sheet's frame. boot.js opens it, then renderDevices fills its three areas on each refresh. */
export function devicesShellHtml() {
  return (
    `<h3>🖥️ Devices</h3>` +
    `<section data-dev-code style="margin:6px 0"></section>` +
    `<h4 class="uxGroupHead">Waiting for approval</h4>` +
    `<section data-dev-pending></section>` +
    `<h4 class="uxGroupHead">Paired devices</h4>` +
    `<section data-dev-list></section>` +
    `<button type="button" class="opt" data-dev-close style="margin-top:8px">Close</button>`
  );
}

/**
 * Fills the sheet from one devices message. send(obj) sends a request to the host.
 * Each refresh rebuilds the three areas, so a button that was tapped is replaced by its next state on the next refresh.
 */
export function renderDevices(body, msg, send, now = Date.now()) {
  const code = body.querySelector("[data-dev-code]");
  const pending = body.querySelector("[data-dev-pending]");
  const list = body.querySelector("[data-dev-list]");
  if (!code || !pending || !list) return;
  code.replaceChildren(codeBlock(msg.code, now, send));
  const waiting = Array.isArray(msg.pending) ? msg.pending : [];
  pending.replaceChildren(
    ...(waiting.length
      ? waiting.map((p) => pendingRow(p, now, send))
      : [el("p", "No phone is waiting.", { class: "hint" })]),
  );
  const devices = Array.isArray(msg.devices) ? msg.devices : [];
  list.replaceChildren(
    ...(devices.length
      ? devices.map((d) => deviceRow(d, now, send))
      : [el("p", "No phone is paired yet.", { class: "hint" })]),
  );
}

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function button(text, onClick) {
  const node = el("button", text, { type: "button", class: "opt" });
  node.addEventListener("click", onClick);
  return node;
}

/** "482913" is shown as "482 913", so it is read out in two halves. */
function spaced(value) {
  return value.length === 6 ? `${value.slice(0, 3)} ${value.slice(3)}` : value;
}

function codeBlock(code, now, send) {
  const box = el("div", null, { style: "text-align:center" });
  if (code && code.value) {
    box.append(
      el("div", spaced(String(code.value)), {
        style: "font-size:2rem;letter-spacing:.15em;font-family:monospace;font-weight:700",
      }),
      el("div", `New phones use this code. It expires in ${formatCountdown(code.expiresAt - now)}.`, { class: "hint" }),
    );
  } else {
    box.append(el("p", "No code yet. Tap New code.", { class: "hint" }));
  }
  box.append(button("New code", () => send({ type: "pair_code_new" })));
  return box;
}

const ROW_STYLE = "border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0";

function pendingRow(p, now, send) {
  const row = el("div", null, { style: ROW_STYLE });
  row.append(
    el("b", p.label || "Phone"),
    el("div", `Asked ${timeAgo(p.requestedAt, now)} · answer within ${formatCountdown(p.expiresAt - now)}`, {
      class: "hint",
    }),
  );
  const actions = el("div", null, { style: "display:flex;gap:6px;margin-top:6px" });
  actions.append(
    button("Allow", () => send({ type: "pair_decide", id: p.id, allow: true })),
    button("Deny", () => send({ type: "pair_decide", id: p.id, allow: false })),
  );
  row.append(actions);
  return row;
}

function deviceRow(d, now, send) {
  const row = el("div", null, { style: ROW_STYLE });
  const notes = [d.live ? "connected now" : "", d.mediaKey ? "picture key" : ""].filter(Boolean).join(" · ");
  row.append(
    el("b", d.label || "Device"),
    el("div", `Paired ${timeAgo(d.pairedAt, now)} · last seen ${timeAgo(d.lastSeenAt, now)}`, { class: "hint" }),
  );
  if (notes) row.append(el("div", notes, { class: "hint" }));
  const armed = armedRemove?.id === d.id && Date.now() - armedRemove.at < CONFIRM_MS;
  const remove = button(armed ? "Tap again to remove" : "Remove", () => {
    if (armedRemove?.id === d.id && Date.now() - armedRemove.at < CONFIRM_MS) {
      armedRemove = null;
      remove.disabled = true;
      remove.textContent = "Removing…";
      send({ type: "device_remove", id: d.id });
      return;
    }
    armedRemove = { id: d.id, at: Date.now() };
    remove.textContent = "Tap again to remove";
  });
  row.append(remove);
  return row;
}

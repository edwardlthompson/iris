/**
 * Unified Device Management & Access sheet (CB-01):
 * - Share any bot via a single-use tunnel-safe QR invite (no manual Device ID needed!).
 * - Manage every paired device — including your own ("This device") and guest devices:
 *   view ID + Copy ID, change role/bot scope, Disconnect live connection, or Remove/Revoke permanently.
 * Every device label is written via textContent so untrusted phone names can never run as markup.
 */
import { formatCountdown, timeAgo } from "./devices-model.js";
import { qrSvg } from "./qr-svg.js";

const CONFIRM_MS = 5000;
let armedRemove = null;
let latestInvite = null;
let inviteHostHint = "";
let pairPopupTimer = null;
let activePairPopupId = "";

const PAIR_POPUP_STYLE =
  "position:fixed;top:16px;right:16px;z-index:9999;max-width:340px;width:calc(100vw - 32px);" +
  "background:var(--card,#141a2b);color:var(--fg,#f1f5f9);border:2px solid var(--accent,#38bdf8);" +
  "border-radius:12px;padding:14px 16px;box-shadow:0 16px 40px rgba(0,0,0,0.55);font-size:14px;";

/** Close the in-app pairing approval popup (optionally only when it matches `id`). */
export function dismissPairApprovalPopup(id = "") {
  if (id && activePairPopupId && activePairPopupId !== id) return false;
  if (pairPopupTimer) {
    clearInterval(pairPopupTimer);
    pairPopupTimer = null;
  }
  activePairPopupId = "";
  const existing = document.getElementById("pairApprovalPopup");
  if (existing) existing.remove();
  return true;
}

/**
 * Show a prominent in-app pairing approval popup on desktop & PWA regardless of the open tab,
 * with one-click Allow, Deny, and Open Devices buttons plus a live expiry countdown.
 */
export function showPairApprovalPopup(req, send, opts = {}) {
  const id = String(req?.id || "");
  if (!id || typeof document === "undefined" || !document.body) return null;
  dismissPairApprovalPopup();
  activePairPopupId = id;
  const card = el("div", null, {
    id: "pairApprovalPopup",
    role: "alertdialog",
    "aria-modal": "true",
    "aria-label": "Device pairing approval",
    "data-pair-id": id,
    style: PAIR_POPUP_STYLE,
  });
  const title = el("div", "🔐 Device waiting for approval", {
    style: "font-weight:700;font-size:15px;margin-bottom:4px",
  });
  const nameEl = el("div", String(req?.label || "New device"), {
    style: "font-weight:600;margin-bottom:4px",
  });
  const timerEl = el("div", "", { class: "hint", style: "margin-bottom:10px" });
  const expiresAt = Number(req?.expiresAt || 0);
  const updateTimer = () => {
    const now = typeof opts.now === "function" ? opts.now() : Date.now();
    if (expiresAt > 0 && now >= expiresAt) {
      dismissPairApprovalPopup(id);
      return;
    }
    timerEl.textContent = expiresAt > 0 ? `Answer within ${formatCountdown(expiresAt - now)}` : "Waiting for your decision";
  };
  updateTimer();
  const actions = el("div", null, { style: "display:flex;gap:8px;flex-wrap:wrap" });
  const allowBtn = button(
    "Allow",
    () => {
      send?.({ type: "pair_decide", id, allow: true });
      dismissPairApprovalPopup(id);
    },
    "uxPrimaryBtn",
  );
  const denyBtn = button("Deny", () => {
    send?.({ type: "pair_decide", id, allow: false });
    dismissPairApprovalPopup(id);
  });
  const openBtn = button("Open Devices", () => {
    dismissPairApprovalPopup(id);
    opts.onOpenDevices?.();
  });
  actions.append(allowBtn, denyBtn, openBtn);
  card.append(title, nameEl, timerEl, actions);
  document.body.append(card);
  pairPopupTimer = setInterval(updateTimer, 1000);
  pairPopupTimer.unref?.();
  allowBtn.focus?.();
  return card;
}

const ROLES = ["bot_guest", "viewer", "approver", "executor", "admin"];

/** The sheet's frame. boot.js opens it, then renderDevices updates each area on every refresh. */
export function devicesShellHtml() {
  return (
    `<h3>🖥️ Devices &amp; Access</h3>` +
    `<h4 class="uxGroupHead">Share a bot via QR invite</h4>` +
    `<section data-dev-invite class="dmCard"></section>` +
    `<h4 class="uxGroupHead">LAN pairing code</h4>` +
    `<section data-dev-code class="dmCard"></section>` +
    `<h4 class="uxGroupHead">Waiting for approval</h4>` +
    `<section data-dev-pending></section>` +
    `<h4 class="uxGroupHead">Paired &amp; connected devices</h4>` +
    `<section data-dev-list></section>` +
    `<button type="button" class="opt" data-dev-close style="margin-top:8px">Close</button>`
  );
}

export function setActiveInvite(invite, hostWs = "") {
  latestInvite = invite || null;
  if (hostWs) inviteHostHint = hostWs;
}

/**
 * Fill the sheet from one `devices` message.
 * `opts` may pass `{ bots, hostWs, publicWebUrl, onScopeSet }`.
 */
export function renderDevices(body, msg, send, now = Date.now(), opts = {}) {
  const inviteBox = body.querySelector("[data-dev-invite]");
  const code = body.querySelector("[data-dev-code]");
  const pending = body.querySelector("[data-dev-pending]");
  const list = body.querySelector("[data-dev-list]");
  if (!code || !pending || !list) return;

  const bots = Array.isArray(opts.bots) ? opts.bots : [];
  const hostWs = opts.hostWs || inviteHostHint || "";
  if (inviteBox) {
    const focused = document.activeElement;
    const editingInvite = Boolean(focused && inviteBox.contains(focused) && /^(INPUT|SELECT)$/.test(focused.tagName));
    if (!editingInvite || opts.forceInviteRender) {
      renderInviteBox(inviteBox, msg.invites || [], bots, hostWs, opts.publicWebUrl || "", now, send);
    }
  }
  code.replaceChildren(codeBlock(msg.code, now, send));
  const waiting = Array.isArray(msg.pending) ? msg.pending : [];
  pending.replaceChildren(
    ...(waiting.length
      ? waiting.map((p) => pendingRow(p, now, send))
      : [el("p", "No phone is waiting.", { class: "hint" })]),
  );
  const devices = Array.isArray(msg.devices) ? msg.devices : [];
  if (msg.notice) {
    list.replaceChildren(el("p", msg.notice, { class: "uxNotice" }));
    return;
  }
  const active = devices.filter((d) => d.live || d.isCurrent);
  const offline = devices.filter((d) => !d.live && !d.isCurrent);
  const nodes = [];
  if (active.length) {
    for (const d of active) nodes.push(deviceRow(d, now, send, bots));
  }
  if (offline.length) {
    const prevOpen = Boolean(list.querySelector("details.dmOffline")?.open);
    const det = el("details", null, { class: "dmOffline" });
    if (prevOpen || !active.length) det.open = true;
    const totalOff = msg.totalDevices ? Math.max(offline.length, msg.totalDevices - active.length) : offline.length;
    det.append(el("summary", `Offline devices (${totalOff}${totalOff > offline.length ? `, showing ${offline.length} newest` : ""})`));
    for (const d of offline) det.append(deviceRow(d, now, send, bots));
    nodes.push(det);
  }
  list.replaceChildren(...(nodes.length ? nodes : [el("p", "No phone is paired yet.", { class: "hint" })]));
}

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function button(text, onClick, cls = "opt") {
  const node = el("button", text, { type: "button", class: cls });
  node.addEventListener("click", onClick);
  return node;
}

function spaced(value) {
  return value.length === 6 ? `${value.slice(0, 3)} ${value.slice(3)}` : value;
}

function defaultChefBotId(bots) {
  return bots.find((b) => /chef/i.test(String(b?.name || "")))?.id || bots[0]?.id || "";
}

function buildPairLink(hostWs, token, publicWebUrl) {
  const q = new URLSearchParams();
  if (hostWs) q.set("host", hostWs);
  q.set("invite", token);
  if (publicWebUrl && /^https:\/\//i.test(publicWebUrl)) {
    const base = publicWebUrl.replace(/\/+$/, "");
    return `${base}/?${q.toString()}`;
  }
  return `iris://pair?${q.toString()}`;
}

function renderInviteBox(box, activeInvites, bots, hostWs, publicWebUrl, now, send) {
  const prevLabel = box.querySelector("#dmInvLabel")?.value || "";
  const prevRole = box.querySelector("#dmInvRole")?.value || "bot_guest";
  const prevBot = box.querySelector("#dmInvBot")?.value || defaultChefBotId(bots);
  const wrap = document.createElement("div");
  wrap.append(
    el(
      "p",
      "Generates a single-use, 15-minute invite QR code (works over Wi-Fi or Cloudflare tunnel) pre-bound to one bot — no Device ID typing needed.",
      { class: "hint" },
    ),
  );
  const controls = el("div", null, { class: "dsControls" });
  const labelIn = el("input", null, {
    id: "dmInvLabel",
    class: "uxInput dsSel",
    placeholder: "Label (e.g. Girlfriend's Phone)",
    value: prevLabel,
  });
  const roleSel = el("select", null, { id: "dmInvRole", class: "uxInput dsSel" });
  for (const r of ROLES) {
    const opt = el("option", r, { value: r });
    if (r === prevRole) opt.selected = true;
    roleSel.append(opt);
  }
  const botSel = el("select", null, { id: "dmInvBot", class: "uxInput dsSel" });
  if (bots.length) {
    for (const b of bots) {
      const opt = el("option", b.name, { value: b.id });
      if (b.id === prevBot) opt.selected = true;
      botSel.append(opt);
    }
  } else {
    botSel.append(el("option", "No bots yet", { value: "" }));
  }
  botSel.hidden = prevRole !== "bot_guest";
  roleSel.addEventListener("change", () => {
    botSel.hidden = roleSel.value !== "bot_guest";
  });
  const genBtn = button(
    "Generate QR Invite",
    () => {
      const role = roleSel.value || "bot_guest";
      const label = labelIn.value.trim() || "Guest Phone";
      const payload = { type: "pair_invite_create", role, label };
      if (role === "bot_guest" && botSel.value) payload.allowedBotIds = [botSel.value];
      send(payload);
    },
    "uxPrimaryBtn",
  );
  controls.append(labelIn, roleSel, botSel);
  wrap.append(controls, genBtn);

  const live = latestInvite && latestInvite.expiresAt > now ? latestInvite : null;
  if (live) {
    const link = buildPairLink(hostWs, live.token, publicWebUrl);
    const qrWrap = el("div", null, { class: "dmQrBox" });
    const svgBox = document.createElement("div");
    svgBox.innerHTML = qrSvg(link, { sizePx: 196, label: `Pairing QR for ${live.label || live.role}` });
    qrWrap.append(svgBox);
    const meta =
      live.role === "bot_guest" && live.allowedBotIds?.length
        ? `${live.label || "Guest"} · bot_guest (${live.allowedBotIds.map((id) => bots.find((b) => b.id === id)?.name || id).join(", ")})`
        : `${live.label || "Device"} · ${live.role}`;
    qrWrap.append(
      el("b", meta),
      el("div", `Single-use · expires in ${formatCountdown(live.expiresAt - now)}`, { class: "hint" }),
      el("div", link, { class: "dmLink" }),
    );
    const qrBtns = el("div", null, { class: "dsControls" });
    const copyBtn = button("Copy Link", () => {
      void navigator.clipboard?.writeText(link).catch(() => {});
      copyBtn.textContent = "Copied ✓";
      setTimeout(() => {
        copyBtn.textContent = "Copy Link";
      }, 1500);
    });
    const revBtn = button(
      "Revoke Invite",
      () => {
        latestInvite = null;
        send({ type: "pair_invite_revoke", id: live.id });
      },
      "uxInlineBtn dsRevoke",
    );
    qrBtns.append(copyBtn, revBtn);
    qrWrap.append(qrBtns);
    wrap.append(qrWrap);
  }

  const others = (Array.isArray(activeInvites) ? activeInvites : []).filter(
    (inv) => !live || inv.id !== live.id,
  );
  if (others.length) {
    const listWrap = el("div", null, { class: "dmInvList" });
    listWrap.append(el("div", `Active unused invites (${others.length}):`, { class: "hint" }));
    for (const inv of others) {
      const r = el("div", null, { class: "dmInvRow" });
      r.append(
        el(
          "span",
          `${inv.label || "Guest"} · ${inv.role} (${formatCountdown(inv.expiresAt - now)} left)`,
          { class: "hint" },
        ),
        button("Show QR", () => {
          latestInvite = inv;
          renderInviteBox(box, activeInvites, bots, hostWs, publicWebUrl, Date.now(), send);
        }),
        button("Revoke", () => send({ type: "pair_invite_revoke", id: inv.id })),
      );
      listWrap.append(r);
    }
    wrap.append(listWrap);
  }
  box.replaceChildren(wrap);
}

function codeBlock(code, now, send) {
  const box = el("div", null, { style: "text-align:center" });
  if (code && code.value) {
    box.append(
      el("div", spaced(String(code.value)), {
        style: "font-size:2rem;letter-spacing:.15em;font-family:monospace;font-weight:700",
      }),
      el("div", `Same Wi-Fi / LAN only. Expires in ${formatCountdown(code.expiresAt - now)}.`, {
        class: "hint",
      }),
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

function deviceRow(d, now, send, bots) {
  const row = el("div", null, { style: ROW_STYLE });
  const role = d.role || "admin";
  const botNames = (d.allowedBotIds || []).map((id) => bots.find((b) => b.id === id)?.name || id);
  const roleBadge =
    role === "bot_guest" && botNames.length ? `bot_guest · ${botNames.join(", ")}` : role;
  const header = el("div", null, { class: "dsMeta" });
  const titleParts = [d.label || "Device", d.isCurrent ? " (This device)" : ""].join("");
  header.append(
    el("b", `${d.live ? "🟢 " : "⚪ "}${titleParts}`),
    el("small", `[${roleBadge}]`, { class: "hint" }),
  );
  row.append(
    header,
    el("div", `Paired ${timeAgo(d.pairedAt, now)} · last seen ${timeAgo(d.lastSeenAt, now)}`, {
      class: "hint",
    }),
  );
  if (d.id) {
    row.append(
      el("div", `ID: ${d.id}`, { class: "hint", style: "font-family:monospace;user-select:all" }),
    );
  }
  const notes = [d.live ? "connected now" : "offline", d.mediaKey ? "picture key" : ""]
    .filter(Boolean)
    .join(" · ");
  if (notes) row.append(el("div", notes, { class: "hint" }));

  // Keep Remove as the first button inside the row so existing confirmation behavior stays primary.
  const actions = el("div", null, {
    style: "display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center",
  });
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
  actions.append(remove);
  if (d.live && d.id) {
    const discBtn = button("Disconnect", () => {
      discBtn.disabled = true;
      discBtn.textContent = "Disconnecting…";
      send({ type: "device_disconnect", id: d.id });
    });
    actions.append(discBtn);
  }
  if (d.id) {
    const copyBtn = button("Copy ID", () => {
      void navigator.clipboard?.writeText(String(d.id)).catch(() => {});
      copyBtn.textContent = "Copied";
      setTimeout(() => {
        copyBtn.textContent = "Copy ID";
      }, 1500);
    });
    actions.append(copyBtn);
  }
  row.append(actions);

  // Inline role & bot scope picker on each device row.
  if (d.id) {
    const scopeRow = el("div", null, { class: "dsControls", style: "margin-top:6px" });
    const roleSel = el("select", null, { class: "uxInput dsSel", "aria-label": `Role for ${d.label || d.id}` });
    for (const r of ROLES) {
      const opt = el("option", r, { value: r });
      if (r === role) opt.selected = true;
      roleSel.append(opt);
    }
    const botSel = el("select", null, { class: "uxInput dsSel", "aria-label": `Allowed bot for ${d.label || d.id}` });
    const curBot = d.allowedBotIds?.[0] || defaultChefBotId(bots);
    for (const b of bots) {
      const opt = el("option", b.name, { value: b.id });
      if (b.id === curBot) opt.selected = true;
      botSel.append(opt);
    }
    botSel.hidden = role !== "bot_guest";
    const sendScope = () => {
      const nextRole = roleSel.value;
      botSel.hidden = nextRole !== "bot_guest";
      const payload = {
        type: "device_scope_set",
        deviceId: d.id,
        role: nextRole,
        label: d.label || d.id,
      };
      if (nextRole === "bot_guest" && botSel.value) payload.allowedBotIds = [botSel.value];
      send(payload);
    };
    roleSel.addEventListener("change", sendScope);
    botSel.addEventListener("change", sendScope);
    scopeRow.append(roleSel, botSel);
    row.append(scopeRow);
  }
  return row;
}

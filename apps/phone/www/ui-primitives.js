/**
 * Shared UI primitives for uniform menus, switches, segmented controls, sheet headers,
 * and destructive action buttons across Iris (UX-09). Pure HTML helpers (no DOM required).
 */
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export function sheetHeadHtml({ title = "", back = false, subtitle = "" } = {}) {
  return (
    `<div class="uxSheetHead">` +
    (back
      ? `<button type="button" class="uxHeadBtn" data-close aria-label="Back">←</button>`
      : `<span class="uxHeadSpacer" aria-hidden="true"></span>`) +
    `<div class="uxSheetTitleWrap"><h3 class="uxSheetTitle">${esc(title)}</h3>` +
    (subtitle ? `<div class="uxSheetSub">${esc(subtitle)}</div>` : "") +
    `</div>` +
    `<button type="button" class="uxHeadBtn" data-close aria-label="Close">✕</button>` +
    `</div>`
  );
}

export function menuRowHtml({ icon = "", label = "", hint = "", value = "", chevron = false, act = "", danger = false, attrs = "", className = "" } = {}) {
  const cls = `opt setRow uxMenuRow${className ? ` ${esc(className)}` : ""}${danger ? " danger" : ""}`;
  return (
    `<button type="button" class="${cls}"${act ? ` data-act="${esc(act)}"` : ""}${attrs ? ` ${attrs}` : ""}>` +
    (icon ? `<span class="uxMenuIcon" aria-hidden="true">${esc(icon)}</span>` : "") +
    `<span class="uxMenuMain"><span class="lbl">${esc(label)}</span>` +
    (hint ? `<span class="uxMenuHint">${esc(hint)}</span>` : "") +
    `</span>` +
    (value ? `<span class="val">${esc(value)}</span>` : "") +
    (chevron ? `<span class="uxMenuChev" aria-hidden="true">›</span>` : "") +
    `</button>`
  );
}

export function switchRowHtml({ label = "", hint = "", checked = false, dataAttr = "", id = "", className = "" } = {}) {
  return (
    `<label class="uxSwitchRow uxSwitchLabel${className ? ` ${esc(className)}` : ""}">` +
    `<span class="uxMenuMain"><span class="lbl">${esc(label)}</span>` +
    (hint ? `<span class="uxMenuHint">${esc(hint)}</span>` : "") +
    `</span>` +
    `<input type="checkbox" class="uxSwitchInput" role="switch"${id ? ` id="${esc(id)}"` : ""}${dataAttr ? ` ${dataAttr}` : ""}${checked ? " checked" : ""}>` +
    `<span class="uxSwitchTrack" aria-hidden="true"></span>` +
    `</label>`
  );
}

export function segControlHtml({ items = [], active = "", dataAttr = "data-seg", ariaLabel = "Options" } = {}) {
  const buttons = items
    .map((it) => {
      const id = String(it.id ?? it.value ?? "");
      const on = id === String(active ?? "");
      return `<button type="button" class="uxSegBtn${on ? " on" : ""}" role="radio" aria-checked="${on}" ${dataAttr}="${esc(id)}">${esc(it.label ?? id)}</button>`;
    })
    .join("");
  return `<div class="uxSeg" role="radiogroup" aria-label="${esc(ariaLabel)}">${buttons}</div>`;
}

export function confirmDangerBtnHtml({ label = "Delete", act = "", armed = false, confirmLabel = "", attrs = "" } = {}) {
  const text = armed ? confirmLabel || `Tap again to ${label.toLowerCase()}` : label;
  return (
    `<button type="button" class="opt danger uxDangerBtn${armed ? " armed" : ""}"` +
    `${act ? ` data-act="${esc(act)}"` : ""}${armed ? ` data-armed="true"` : ""}${attrs ? ` ${attrs}` : ""}>` +
    `<span class="lbl">${esc(text)}</span></button>`
  );
}

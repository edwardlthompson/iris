/**
 * Runtime accessibility / density theme presets & safe custom CSS variable themes (D-022).
 * Only allows whitelisted CSS custom properties (--iris-* / --bg / --fg / --accent / --border).
 */
const PRESET_KEY = "iris.themePreset.v1";
const CUSTOM_KEY = "iris.customThemeVars.v1";
const ALLOWED_VAR = /^--(?:iris-[a-z0-9-]+|bg|fg|card|border|accent|font-scale)$/i;

export const THEME_PRESETS = {
  default: { label: "Default", hint: "Standard Iris contrast and spacing.", vars: {} },
  "high-contrast": {
    label: "High Contrast",
    hint: "Brighter text, crisp borders, deeper canvas.",
    vars: { "--bg": "#000000", "--fg": "#ffffff", "--border": "#94a3b8", "--accent": "#38bdf8" },
  },
  compact: {
    label: "Compact",
    hint: "Tighter typography scale for information density.",
    vars: { "--font-scale": "0.9" },
  },
  "dyslexia-friendly": {
    label: "Reading Friendly",
    hint: "Roomier spacing and softer high-legibility foreground.",
    vars: { "--font-scale": "1.08", "--fg": "#f1f5f9", "--border": "#64748b" },
  },
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function getActiveThemePreset(storage = globalThis.localStorage) {
  try {
    const val = storage?.getItem(PRESET_KEY) || "default";
    return THEME_PRESETS[val] ? val : "default";
  } catch {
    return "default";
  }
}

export function loadCustomThemeVars(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(CUSTOM_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCustomThemeVars(rawJson, storage = globalThis.localStorage) {
  const parsed = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Theme variables must be a JSON object.");
  }
  const clean = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (ALLOWED_VAR.test(k) && typeof v === "string" && !/[;{}<>]/.test(v)) {
      clean[k] = v.trim().slice(0, 64);
    }
  }
  storage?.setItem(CUSTOM_KEY, JSON.stringify(clean));
  return clean;
}

export function applyThemePreset(presetId, opts = {}) {
  const storage = opts.storage || globalThis.localStorage;
  const doc = opts.doc || globalThis.document;
  const id = THEME_PRESETS[presetId] ? presetId : "default";
  storage?.setItem(PRESET_KEY, id);
  const root = doc?.documentElement;
  if (root) {
    root.dataset.themePreset = id;
    const allVars = { ...THEME_PRESETS[id].vars, ...loadCustomThemeVars(storage) };
    for (const [k, v] of Object.entries(allVars)) root.style.setProperty(k, v);
    if (id === "dyslexia-friendly") root.style.letterSpacing = "0.025em";
    else root.style.removeProperty("letter-spacing");
    if (allVars["--font-scale"]) root.style.fontSize = `${Math.round(Number(allVars["--font-scale"]) * 100)}%`;
    else root.style.removeProperty("font-size");
  }
  return id;
}

export function renderThemePresetsSheetHtml(activeId = "default", customJson = "{}") {
  const buttons = Object.entries(THEME_PRESETS)
    .map(
      ([id, info]) =>
        `<button type="button" class="opt${id === activeId ? " on" : ""}" data-tp-pick="${esc(id)}" style="flex-direction:column;align-items:flex-start;text-align:left;margin:4px 0">` +
        `<b>${esc(info.label)}${id === activeId ? " ✓" : ""}</b>` +
        `<span class="hint">${esc(info.hint)}</span></button>`,
    )
    .join("");
  return (
    `<h3>🎨 Theme Presets &amp; Custom Vars</h3>` +
    buttons +
    `<label style="display:block;margin:8px 0">Custom CSS vars JSON<textarea id="tpVarsIn" class="uxInput" rows="3" style="display:block;width:100%;box-sizing:border-box;margin-top:4px;font-family:monospace;font-size:12px">${esc(customJson)}</textarea></label>` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">` +
    `<button type="button" class="opt" id="tpApplyCustomBtn">Apply Custom</button>` +
    `<button type="button" class="opt" id="tpCloseBtn">Close</button></div>`
  );
}

import { closeButtonHtml } from "./close-button.js";
import { closeSheet, openSheet } from "./shell.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

const MIRROR_MODES = [
  { id: "professional", label: "Professional", hint: "Crisp, polite, strictly technical." },
  { id: "mirror", label: "Mirror Me", hint: "Matches your warmth, edge, pacing, and vibe." },
  { id: "unfiltered", label: "Unfiltered / Banter", hint: "Playful, candid, casual banter & profanity." },
];

export function showUserProfileSheet({
  profile,
  onSave,
  onForget,
  onReset,
  onCelebrateTest,
}) {
  const p = profile || {
    id: "default",
    displayName: "",
    mirrorMode: "mirror",
    styleFingerprint: { formality: "casual", warmth: "neutral", profanityAllowed: false, pacing: "balanced" },
    roleAndLife: [],
    interactionStyle: [],
    codingGoals: [],
    repeatedPatterns: {},
    notes: [],
  };
  const fp = p.styleFingerprint || {};
  const modeButtons = MIRROR_MODES.map(
    (m) =>
      `<button type="button" class="opt${p.mirrorMode === m.id ? " on" : ""}" data-mirror="${m.id}" style="flex-direction:column;align-items:stretch;text-align:left"><span class="lbl" style="flex:none">${esc(m.label)}${p.mirrorMode === m.id ? " ✓" : ""}</span><span class="hint" style="display:block;margin-top:4px">${esc(m.hint)}</span></button>`,
  ).join("");

  const sectionList = (title, secKey, items) => {
    const rows = (items || []).length
      ? items
          .map(
            (item, idx) =>
              `<div class="uxRow" style="justify-content:space-between;gap:8px;margin-top:6px"><span style="font-size:12px;opacity:.9">${esc(item)}</span><button type="button" class="opt uxInlineBtn" data-forget="${secKey}" data-idx="${idx}" style="flex:none;padding:4px 8px;font-size:11px">Forget</button></div>`,
          )
          .join("")
      : `<p class="hint" style="margin:4px 0">Nothing saved yet — Iris learns naturally as you chat.</p>`;
    return `<div style="margin-top:10px"><b>${esc(title)}</b>${rows}</div>`;
  };

  const patterns = Object.entries(p.repeatedPatterns || {})
    .filter(([, c]) => c >= 2)
    .map(([k, c]) => `${k} (${c}x)`)
    .join(", ");

  openSheet(
    `<h3>My Profile & Personality</h3>` +
      `<p class="hint">Encrypted locally on your PC (AES-256-GCM) and shared across all chat, schedule, and code bots.</p>` +
      `<div class="uxRow" style="gap:6px;margin:8px 0"><input id="upDisplayName" class="uxInput" value="${esc(p.displayName || "")}" placeholder="Your name (e.g. Edward)" aria-label="Your name"><button type="button" class="opt uxInlineBtn" id="upSaveName">Save</button></div>` +
      `<div style="margin-top:8px"><b>Personality Mirroring</b>${modeButtons}</div>` +
      `<button type="button" class="opt${fp.profanityAllowed ? " on" : ""}" id="upProfanityToggle" style="margin-top:8px">Mirror casual profanity / banter (${fp.profanityAllowed ? "On ✓" : "Off"})</button>` +
      `<div class="setGuide" style="margin-top:10px"><b>Your Vibe:</b> ${esc(fp.warmth || "neutral")} · ${esc(fp.formality || "casual")} · ${esc(fp.pacing || "balanced")}${patterns ? `<br><small>Frequent workflows: ${esc(patterns)}</small>` : ""}</div>` +
      sectionList("Life & Daily Context", "roleAndLife", p.roleAndLife) +
      sectionList("Interaction & Style", "interactionStyle", p.interactionStyle) +
      sectionList("App Vision & Coding Goals", "codingGoals", p.codingGoals) +
      sectionList("Remembered Notes", "notes", p.notes) +
      `<div class="uxRow" style="gap:8px;margin-top:12px">` +
      `<button type="button" class="opt" id="upTestCelebrate" style="flex:1">🎉 Test Release Confetti</button>` +
      `<button type="button" class="opt" id="upResetProfile" style="flex:1">Reset Profile</button>` +
      `</div>` +
      closeButtonHtml(),
    {
      key: "user-profile",
      redraw: () => showUserProfileSheet({ profile, onSave, onForget, onReset, onCelebrateTest }),
    },
  );

  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-mirror],[data-forget],[data-close],#upSaveName,#upProfanityToggle,#upResetProfile,#upTestCelebrate");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.id === "upSaveName") {
      const name = document.getElementById("upDisplayName")?.value?.trim();
      if (name) onSave?.({ displayName: name });
      return;
    }
    if (t.dataset.mirror) {
      onSave?.({ mirrorMode: t.dataset.mirror });
      return;
    }
    if (t.id === "upProfanityToggle") {
      onSave?.({ profanityAllowed: !fp.profanityAllowed });
      return;
    }
    if (t.dataset.forget) {
      onForget?.(t.dataset.forget, Number(t.dataset.idx));
      return;
    }
    if (t.id === "upResetProfile") {
      onReset?.();
      return;
    }
    if (t.id === "upTestCelebrate") {
      closeSheet();
      onCelebrateTest?.();
    }
  };
}

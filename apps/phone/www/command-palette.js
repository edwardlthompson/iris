/** Ctrl+K Command Palette + rich audio chime profiles. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function openCommandPalette(commands = []) {
  const render = (q) => {
    const needle = String(q || "").trim().toLowerCase();
    return commands
      .filter((c) => !needle || c.label.toLowerCase().includes(needle))
      .slice(0, 16)
      .map((c, i) => `<button type="button" class="opt" data-cmd-idx="${i}">${esc(c.label)}</button>`)
      .join("");
  };
  openSheet(
    `<h3>Command Palette</h3>` +
      `<input id="cmdPalIn" class="uxInput" placeholder="Type a command (Ctrl+K)…" aria-label="Command palette">` +
      // Not class setGuide: css/remote-a.css hides .setGuide inside #sheet, which would hide every option.
      `<div id="cmdPalList" style="margin-top:8px">${render("")}</div>` +
      closeButtonHtml(),
  );
  // openSheet fills #sheet and returns nothing, so the palette reads its own sheet back from the DOM.
  const body = document.getElementById("sheet");
  if (!body) return;
  const input = body.querySelector("#cmdPalIn");
  const list = body.querySelector("#cmdPalList");
  const bind = () => {
    const needle = (input?.value || "").trim().toLowerCase();
    const visible = commands.filter((c) => !needle || c.label.toLowerCase().includes(needle)).slice(0, 16);
    list?.querySelectorAll("[data-cmd-idx]").forEach((b) =>
      b.addEventListener("click", () => {
        const idx = Number(b.getAttribute("data-cmd-idx"));
        closeSheet();
        visible[idx]?.run?.();
      }),
    );
  };
  bind();
  input?.focus();
  input?.addEventListener("input", () => {
    if (list) list.innerHTML = render(input.value);
    bind();
  });
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
}

/** Play a subtle WebAudio chime profile when a background turn finishes. */
export function playChimeProfile(profile = "subtle") {
  if (profile === "off" || typeof AudioContext === "undefined") return;
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = profile === "arcade" ? "triangle" : "sine";
    osc.frequency.value = profile === "bell" ? 880 : profile === "arcade" ? 660 : 523.25;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    /* ignore */
  }
}

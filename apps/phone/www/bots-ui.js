/** Bots & Schedules sheet: manage custom Iris bots (Grok-bot equivalent) and recurring schedules. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showBotsSchedulesSheet({ bots = [], schedules = [] } = {}, actions = {}) {
  const botRows = bots.length
    ? bots
        .map(
          (b) =>
            `<div class="setLine" style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0">` +
            `<span><b>${esc(b.name)}</b> <small>(${esc(b.mode)})</small></span>` +
            `<span style="display:flex;gap:4px">` +
            `<button type="button" class="opt" style="width:auto;padding:4px 8px;margin:0" data-brun="${esc(b.id)}">Ask</button>` +
            `<button type="button" class="opt" style="width:auto;padding:4px 8px;margin:0" data-bdel="${esc(b.id)}">Del</button>` +
            `</span></div>`,
        )
        .join("")
    : `<p class="hint">No custom bots yet. Create one below or with <code>/bot add</code>.</p>`;

  const schedRows = schedules.length
    ? schedules
        .map(
          (s) =>
            `<div class="setLine" style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0">` +
            `<span><b>${esc(s.name)}</b> <small><code>${esc(s.cron)}</code>${s.lastStatus ? ` · ${esc(s.lastStatus)}` : ""}</small></span>` +
            `<span style="display:flex;gap:4px">` +
            `<button type="button" class="opt" style="width:auto;padding:4px 8px;margin:0" data-srun="${esc(s.id)}">Run</button>` +
            `<button type="button" class="opt" style="width:auto;padding:4px 8px;margin:0" data-sdel="${esc(s.id)}">Del</button>` +
            `</span></div>`,
        )
        .join("")
    : `<p class="hint">No schedules yet. Add a daily cron below or with <code>/schedule add</code>.</p>`;

  openSheet(
    `<h3>Bots & Schedules</h3>` +
      `<div class="setGuide"><b>Custom Bots</b>${botRows}` +
      `<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">` +
      `<input id="botName" placeholder="Bot name (e.g. Morning Brief)" style="padding:7px;border-radius:8px">` +
      `<input id="botPrompt" placeholder="Persona / instructions" style="padding:7px;border-radius:8px">` +
      `<button type="button" class="opt" data-badd><span class="lbl">Add Chat Bot</span></button>` +
      `</div></div>` +
      `<div class="setGuide" style="margin-top:10px"><b>Schedules</b>${schedRows}` +
      `<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">` +
      `<input id="schedCron" placeholder="Cron (e.g. 0 7 * * * for 7am daily)" style="padding:7px;border-radius:8px">` +
      `<input id="schedName" placeholder="Schedule name" style="padding:7px;border-radius:8px">` +
      `<input id="schedPrompt" placeholder="Task prompt (e.g. Summarize today's AI news)" style="padding:7px;border-radius:8px">` +
      `<button type="button" class="opt" data-sadd><span class="lbl">Add Schedule</span></button>` +
      `</div></div>` +
      closeButtonHtml(),
  );

  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-badd],[data-bdel],[data-brun],[data-sadd],[data-sdel],[data-srun],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.hasAttribute("data-badd")) {
      const name = document.getElementById("botName")?.value?.trim();
      const systemPrompt = document.getElementById("botPrompt")?.value?.trim();
      if (name && systemPrompt) actions.onSaveBot?.({ name, systemPrompt, mode: "chat" });
      return;
    }
    if (t.dataset.bdel) return actions.onDeleteBot?.(t.dataset.bdel);
    if (t.dataset.brun) {
      const text = globalThis.prompt?.("Message for this bot:")?.trim();
      if (text) {
        closeSheet();
        actions.onRunBot?.(t.dataset.brun, text);
      }
      return;
    }
    if (t.hasAttribute("data-sadd")) {
      const cron = document.getElementById("schedCron")?.value?.trim();
      const name = document.getElementById("schedName")?.value?.trim();
      const prompt = document.getElementById("schedPrompt")?.value?.trim();
      if (cron && name && prompt) actions.onSaveSchedule?.({ cron, name, prompt, mode: "chat" });
      return;
    }
    if (t.dataset.sdel) return actions.onDeleteSchedule?.(t.dataset.sdel);
    if (t.dataset.srun) {
      closeSheet();
      actions.onRunSchedule?.(t.dataset.srun);
    }
  };
}

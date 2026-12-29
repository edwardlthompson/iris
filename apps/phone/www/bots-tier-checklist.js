/**
 * The "Tiers Auto may use" checklist inside a bot's settings. It is the same list as the coding chat's Routing menu,
 * because the host keeps one disabledTiers list and applies it to Chat and to every bot.
 */
import { tierChecklist } from "./routing-tiers-model.js";

/** The checklist rows, each a toggle. The row that cannot be switched off says so. */
export function botTierRowsHtml(disabled) {
  return tierChecklist(disabled)
    .map((t) => {
      const note = t.last ? `${t.hint} · keep at least one on` : t.hint;
      const sub = t.on ? note : `${t.hint} · off, Auto skips it`;
      return (
        `<button type="button" class="botTierRow${t.on ? " on" : ""}" role="checkbox" aria-checked="${t.on}"` +
        ` data-bt="tier" data-tier="${t.id}"${t.last ? ` aria-disabled="true"` : ""}>` +
        `<span>${t.on ? "☑" : "☐"} ${t.label}</span><small>${sub}</small></button>`
      );
    })
    .join("");
}

/** The whole block for the bot form. Its rows are repainted in place when a tier is toggled. */
export function botTierChecklistHtml(disabled) {
  return (
    `<div class="botTierBox" id="btTierBox">` +
    `<span class="botTierTitle">🎚️ Tiers Auto may use</span>` +
    `<p class="botsFormHint">Shared with the coding chat's Routing menu. Switching a tier off here switches it off for Chat too.</p>` +
    botTierRowsHtml(disabled) +
    `</div>`
  );
}

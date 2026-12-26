/**
 * Bots tab delegation ledger table (S87-06).
 * Shows rows, audit drift counts, and Keep / Pause / Delete controls per row.
 */
import { escHtml as esc } from "./bots-tab-form.js";

export function ledgerPanelHtml({ rows = [], audit = null, loading = false } = {}) {
  if (loading) {
    return `<section class="ledgerPanel" aria-label="Team ledger"><p class="hint">Loading ledger…</p></section>`;
  }
  const orphans = audit?.orphanRoutines?.length ?? 0;
  const missing = audit?.rowsWithoutRoutine?.length ?? 0;
  const unset = audit?.claimedButUnset?.length ?? 0;
  const summary =
    audit != null
      ? `<p class="ledgerAuditMeta" data-ledger-audit>Orphan routines: ${orphans} · Missing routine: ${missing} · Claimed-but-unset: ${unset}</p>`
      : "";
  if (!rows.length) {
    return (
      `<section class="ledgerPanel" aria-label="Team ledger">` +
      `<div class="ledgerHead"><h3>Team Ledger</h3><button type="button" class="botsBtn" data-bt="closeLedger">Close</button></div>` +
      summary +
      `<p class="hint">No delegated ledger rows yet. Create a bot remit or use an orchestrator bot to propose one.</p>` +
      `</section>`
    );
  }
  const body = rows
    .map((r) => {
      const id = esc(r.id);
      return (
        `<tr data-ledger-row="${id}">` +
        `<td>${esc(r.assigneeBotId)}</td>` +
        `<td>${esc(r.brief)}</td>` +
        `<td>${esc(r.trigger)}</td>` +
        `<td><span class="ledgerStatus ledgerStatus-${esc(r.status)}">${esc(r.status)}</span></td>` +
        `<td class="ledgerActions">` +
        `<button type="button" class="botsBtn" data-ledger-act="keep" data-id="${id}" aria-label="Keep ${id}">Keep</button> ` +
        `<button type="button" class="botsBtn" data-ledger-act="pause" data-id="${id}" aria-label="Pause ${id}">Pause</button> ` +
        `<button type="button" class="botsBtn danger" data-ledger-act="delete" data-id="${id}" aria-label="Delete ${id}">Delete</button>` +
        `</td></tr>`
      );
    })
    .join("");
  return (
    `<section class="ledgerPanel" aria-label="Team ledger">` +
    `<div class="ledgerHead"><h3>Team Ledger (${rows.length})</h3><button type="button" class="botsBtn" data-bt="closeLedger">Close</button></div>` +
    summary +
    `<div class="ledgerTableWrap"><table class="ledgerTable"><thead><tr>` +
    `<th>Bot</th><th>Brief</th><th>Trigger</th><th>Status</th><th>Actions</th>` +
    `</tr></thead><tbody>${body}</tbody></table></div>` +
    `</section>`
  );
}

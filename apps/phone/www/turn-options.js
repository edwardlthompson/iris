/**
 * The turn options menu. Once a turn has ended, the action bar shows its end-of-turn line and one "Turn options" button
 * (bars-ui.js). The menu holds everything else about the turn: what it checked, the one undo, the diff and checkpoints,
 * the next steps, "Run the last prompt again" and "Run on a stronger model". Plain HTML, so the page draws it and the
 * tests read it. The clicks are handled in boot.js.
 */
import { escalateButtonHtml } from "./escalate-ui.js";
import { followUpChipsHtml } from "./chat-ux.js";
import { proofReceiptHtml, requirementsSummary } from "./proof-receipt.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/** The menu's one undo: the turn's own snapshot when it has one, else the checkpoint, else there is nothing to undo. */
function undoHtml(turnId, checkpointId) {
  if (turnId) {
    return `<button type="button" class="turnMenuBtn turnMenuDanger" data-turn-undo="${esc(turnId)}">Undo this turn</button><p class="turnMenuHelp">Puts the files back to how they were before this turn. Your chat messages stay.</p>`;
  }
  if (checkpointId) {
    return `<button type="button" class="turnMenuBtn turnMenuDanger" data-turn-checkpoint="${esc(checkpointId)}">Undo this turn</button><p class="turnMenuHelp">Puts the files back to the last checkpoint, from before this turn. Your chat messages stay.</p>`;
  }
  return `<p class="turnMenuHelp">Nothing to undo for this turn.</p>`;
}

/** The "Try again" block: run the last prompt again, or again on a stronger model. Left out when neither applies. */
function tryAgainHtml({ regen, escalate }) {
  if (!regen && !escalate) return "";
  const rows = [];
  if (regen) {
    rows.push(
      `<div class="turnMenuRow"><button type="button" class="turnMenuBtn" data-turn-regen>Run the last prompt again</button><p class="turnMenuHelp">Sends the same prompt as a new turn. The current reply stays in the chat.</p></div>`,
    );
  }
  if (escalate) {
    rows.push(
      `<div class="turnMenuRow">${escalateButtonHtml()}<p class="turnMenuHelp">Runs your last prompt again on a stronger model.</p></div>`,
    );
  }
  return `<div class="turnMenuBlock"><h3 class="turnMenuSection">Try again</h3>${rows.join("")}</div>`;
}

/** The whole menu for one turn. A section with nothing to show is left out. */
export function turnOptionsHtml({
  receipt = null,
  turnId = "",
  checkpointId = "",
  escalate = false,
  followUps = false,
  regen = false,
} = {}) {
  const summary = requirementsSummary(receipt?.checklist);
  const checks = proofReceiptHtml(receipt);
  return `<section class="turnMenu" role="dialog" aria-label="Turn options">
    <header class="turnMenuHead">
      <h2 class="turnMenuTitle">Turn options</h2>
      ${summary ? `<p class="turnMenuSub">${esc(summary)}</p>` : ""}
    </header>
    ${checks ? `<div class="turnMenuBlock">${checks}</div>` : ""}
    <div class="turnMenuBlock">
      <h3 class="turnMenuSection">Changes from this turn</h3>
      <div class="turnMenuRow">${undoHtml(turnId, checkpointId)}</div>
      <div class="turnMenuRow">
        <button type="button" class="turnMenuBtn" data-turn-diff>Review changed files</button>
        <p class="turnMenuHelp">See every file the repo has changed.</p>
      </div>
      <div class="turnMenuRow">
        <button type="button" class="turnMenuBtn" data-turn-checkpoints>All checkpoints</button>
        <p class="turnMenuHelp">Pick an earlier checkpoint to go back to.</p>
      </div>
    </div>
    ${followUps ? `<div class="turnMenuBlock"><h3 class="turnMenuSection">Next step</h3>${followUpChipsHtml()}</div>` : ""}
    ${tryAgainHtml({ regen, escalate })}
    <div class="turnMenuBlock"><button type="button" class="turnMenuBtn" data-turn-close>Close</button></div>
  </section>`;
}

// The sheet a bot's approval opens on the phone. It opens on any tab, so a step can be allowed from the Bots tab, where
// the chat's action bar is out of sight.

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/**
 * The sheet for one bot approval. Each button carries the request id and its label, so one tap answers the host.
 * The labels are the host's own, or Allow and Deny when it sends none. The sheet says which bot wants the step, who
 * asked that bot (when another bot did), the step, its whole text when the summary cut it short, and what each answer
 * does. The step text uses its own classes: the settings sheet hides .setGuide, and must not hide this.
 */
export function botApprovalSheetHtml({ id, bot, askedBy, summary, detail, labels, timeoutMin }) {
  const names = Array.isArray(labels) && labels.length ? labels : ["Allow", "Deny"];
  const buttons = names
    .map((label) => {
      const cls = /^(allow|approve|accept|yes)$/i.test(label) ? "opt primary" : "opt";
      return `<button type="button" class="${cls}" data-approval="${esc(id)}" data-decision="${esc(label)}"><span class="lbl">${esc(label)}</span></button>`;
    })
    .join("");
  const step = String(summary ?? "");
  // The whole text shows only when the summary cut it short, so the sheet does not repeat the same words twice.
  const full = String(detail ?? "").trim();
  const more = full && !step.includes(full) ? `<pre class="approvalDetail">${esc(full)}</pre>` : "";
  const who = bot
    ? `<p class="approvalWho">${esc(bot)}${askedBy ? ` (asked by ${esc(askedBy)})` : ""} wants to:</p>`
    : "";
  const wait = Number(timeoutMin) > 0 ? ` No answer in ${Number(timeoutMin)} minutes counts as Deny.` : "";
  const note = `<p class="approvalNote">Allow runs this step. Deny skips it, and the bot answers without it.${wait}</p>`;
  return (
    `<h3>Approve a step</h3>${who}<p class="approvalStep">${esc(step)}</p>${more}${note}` +
    `<div class="approvalButtons">${buttons}</div>`
  );
}

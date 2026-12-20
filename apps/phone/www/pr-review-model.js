/**
 * The phone's side of the PR review comments (A-052). The phone sends { type: "pr_review_comments" } and the host answers
 * with pr_review_comments_result: { ok, text }. Read only: nothing is replied to or resolved from here.
 * The text comes from GitHub, so every character is escaped before it reaches the page.
 */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The message that asks the host for the review comments of the current branch's pull request. */
export function prReviewMessage() {
  return { type: "pr_review_comments" };
}

/** The sheet that shows the review comments, or the reason they could not be read. */
export function prReviewSheetHtml(msg) {
  const text =
    typeof msg?.text === "string" && msg.text.trim() ? msg.text.trim() : "Could not read the review comments.";
  return `<h3>PR review comments</h3><div class="setGuide" style="white-space:pre-wrap">${esc(text)}</div><button type="button" class="opt" data-close><span class="lbl">OK</span></button>`;
}

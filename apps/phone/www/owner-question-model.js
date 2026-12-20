/**
 * A question the host asks the owner during a run (A-036). The host sends owner_question with two to four choices.
 * The phone shows the choices as the bar's buttons and answers with the chosen label, through the same approval
 * message that Allow and Deny use. If no one answers within two minutes, the host picks its last choice.
 */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The choices of a usable owner_question message, or null when the message is not one. */
export function ownerQuestionChoices(msg) {
  if (!msg || msg.type !== "owner_question") return null;
  if (typeof msg.id !== "string" || !msg.id) return null;
  if (typeof msg.question !== "string" || !msg.question.trim()) return null;
  if (!Array.isArray(msg.choices)) return null;
  const choices = msg.choices.map((c) => (typeof c === "string" ? c.trim() : ""));
  if (choices.length < 2 || choices.length > 4 || choices.some((c) => !c)) return null;
  return choices;
}

/** The approval message that answers the question with the chosen label. */
export function ownerAnswerMessage(msg, label) {
  return { type: "approval", id: msg.id, decision: label };
}

/** The sheet body that shows the question. The text is escaped, so it is never read as markup. */
export function ownerQuestionSheetHtml(msg, choices) {
  const question = esc(String(msg.question).trim().slice(0, 300));
  const last = esc(choices[choices.length - 1] ?? "");
  return `<h3>Iris has a question</h3><div class="setGuide" style="white-space:pre-wrap">${question}</div><div class="setGuide">If you do not answer within two minutes, Iris picks "${last}".</div>`;
}

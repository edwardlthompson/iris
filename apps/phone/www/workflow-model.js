/**
 * The phone's side of the workflow canvas (A-042). The phone asks the host to run a saved workflow with workflow_run,
 * and the host answers with workflow_run_result: { ok, steps: [{ id, output }] } or { ok: false, error }.
 */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The message that runs the saved workflow `id`. Characters that cannot be in an id are dropped. */
export function workflowRunMessage(id) {
  const clean = String(id ?? "").replace(/[^\w.-]/g, "").slice(0, 80);
  return clean ? { type: "workflow_run", id: clean } : null;
}

/** The sheet that reports a workflow run, or null for a message that is not a run result. */
export function workflowResultSheetHtml(msg) {
  if (!msg || msg.type !== "workflow_run_result") return null;
  let text;
  if (!msg.ok) {
    text = `Workflow not run: ${String(msg.error || "unknown error").slice(0, 200)}`;
  } else {
    const steps = Array.isArray(msg.steps) ? msg.steps : [];
    if (!steps.length) {
      text = "Workflow ran. It has no steps.";
    } else {
      const last = String(steps[steps.length - 1]?.output ?? "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .trim()
        .slice(0, 300);
      text = `Workflow ran (${steps.length} step${steps.length === 1 ? "" : "s"}). Last output: ${last || "(none)"}`;
    }
  }
  return `<h3>Workflow</h3><div class="setGuide" style="white-space:pre-wrap">${esc(text)}</div><button type="button" class="opt" data-close><span class="lbl">OK</span></button>`;
}

/** Multi-Model Arena side-by-side voting + visual node workflow canvas. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showArenaSheet({ prompt = "", a = { model: "Model A", text: "" }, b = { model: "Model B", text: "" }, onVote } = {}) {
  const body = openSheet(
    `<h3>Multi-Model Arena</h3>` +
      (prompt ? `<p class="hint">${esc(prompt)}</p>` : "") +
      `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">` +
      `<div class="setGuide"><b>${esc(a.model)}</b><div style="font-size:12px;margin:6px 0">${esc(a.text || "Ready")}</div><button type="button" class="opt uxInlineBtn" data-vote="a">Vote A</button></div>` +
      `<div class="setGuide"><b>${esc(b.model)}</b><div style="font-size:12px;margin:6px 0">${esc(b.text || "Ready")}</div><button type="button" class="opt uxInlineBtn" data-vote="b">Vote B</button></div>` +
      `</div>` +
      closeButtonHtml(),
  );
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelector("[data-vote='a']")?.addEventListener("click", () => {
    onVote?.(a.model, b.model);
    closeSheet();
  });
  body.querySelector("[data-vote='b']")?.addEventListener("click", () => {
    onVote?.(b.model, a.model);
    closeSheet();
  });
}

export function showWorkflowCanvasSheet(graphs = [], { onSave, onRun } = {}) {
  const nodesHtml = (g) =>
    g.nodes.map((n) => `<span class="followChip">${esc(n.kind)}: ${esc(n.label)}</span>`).join(" → ");
  const listHtml = graphs.length
    ? graphs
        .map(
          (g) =>
            `<div class="setGuide" style="margin-bottom:8px">` +
            `<div class="uxSplitRow"><b>${esc(g.name)}</b><button type="button" class="opt uxInlineBtn" data-wf-run="${esc(g.id)}">Run</button></div>` +
            `<div class="followUpRow">${nodesHtml(g)}</div></div>`,
        )
        .join("")
    : `<p class="hint">No visual workflows saved yet.</p>`;
  const body = openSheet(
    `<h3>Workflow Canvas</h3>${listHtml}` +
      `<button type="button" class="opt" data-wf-new>+ New Trigger → Prompt → Notify Flow</button>` +
      closeButtonHtml(),
  );
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelector("[data-wf-new]")?.addEventListener("click", () => {
    onSave?.({
      id: `wf-${Date.now()}`,
      name: "Daily Repo Check",
      nodes: [
        { id: "n1", kind: "trigger", label: "Schedule 9am", config: {} },
        { id: "n2", kind: "prompt", label: "Summarize git log & tests", config: { prompt: "Summarize recent git commits." } },
        { id: "n3", kind: "notify", label: "Push to Phone", config: {} },
      ],
      edges: [{ from: "n1", to: "n2" }, { from: "n2", to: "n3" }],
    });
  });
  body.querySelectorAll("[data-wf-run]").forEach((b) =>
    b.addEventListener("click", () => onRun?.(b.getAttribute("data-wf-run"))),
  );
}

/**
 * Schedule Calendar, Conflicts, Commitments, Held Runs, DLQ Replay & Rollup Digest UI (C-019, C-022, C-024..C-027).
 * Uses explicit bordered card markup (never .setGuide inside #sheet).
 */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function renderScheduleCalendarHtml(report, held = [], dlqCount = 0) {
  const conflicts = Array.isArray(report?.conflicts) ? report.conflicts : [];
  const slots = Array.isArray(report?.slots) ? report.slots : [];
  const load = Array.isArray(report?.hourlyLoad) ? report.hourlyLoad : [];
  const maxLoad = Math.max(1, ...load);
  const bars = load
    .map((n, h) => {
      const pct = Math.round((n / maxLoad) * 100);
      return `<div title="${h}:00 — ${n} runs" style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px"><div style="width:100%;height:34px;display:flex;align-items:flex-end"><div style="width:100%;height:${Math.max(4, pct)}%;background:${n > 2 ? "#f59e0b" : "#38bdf8"};border-radius:2px"></div></div><small style="font-size:8px;opacity:.7">${h % 6 === 0 ? h : ""}</small></div>`;
    })
    .join("");
  const conflictHtml = conflicts.length
    ? `<div style="border:1px solid #f59e0b;border-radius:8px;padding:8px;margin:6px 0"><b>⚠️ Overlaps (${conflicts.length})</b>` +
      conflicts
        .slice(0, 6)
        .map((c) => `<div class="hint">${esc(c.minute)} — ${esc(c.names.join(", "))}</div>`)
        .join("") +
      `</div>`
    : `<div class="hint" style="margin:4px 0">No schedule overlaps detected over the next ${report?.days ?? 7} days.</div>`;
  const heldHtml = held.length
    ? `<div style="border:1px solid #38bdf8;border-radius:8px;padding:8px;margin:6px 0"><b>⏸ Held for Approval (${held.length})</b>` +
      held
        .map(
          (s) =>
            `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:4px">` +
            `<span><b>${esc(s.name)}</b> <small class="hint">${esc(s.heldStep || "")}</small></span>` +
            `<button type="button" class="smBtn" data-cal-resume="${esc(s.id)}">Approve &amp; Resume</button></div>`,
        )
        .join("") +
      `</div>`
    : "";
  const upcoming = slots
    .slice(0, 20)
    .map(
      (sl) =>
        `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:6px 8px;margin:4px 0;display:flex;justify-content:space-between;gap:6px">` +
        `<span><b>${esc(sl.name)}</b> <small>[${esc(sl.priority)}]</small></span>` +
        `<small class="hint">${esc(sl.at.replace("T", " "))}</small></div>`,
    )
    .join("");
  return (
    `<h3>📅 Schedule Calendar (${report?.days ?? 7}d)</h3>` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">` +
    `<button type="button" class="opt" id="calSnoozeAllBtn">😴 Snooze All 1h</button>` +
    `<button type="button" class="opt" id="calDlqBtn">🧰 Held &amp; DLQ (${held.length + dlqCount})</button>` +
    `<button type="button" class="opt" id="calDigestBtn">📰 Evening Digest</button></div>` +
    `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0"><div class="hint" style="margin-bottom:4px">24-hour load heatmap (power keep-awake active while schedules enabled)</div><div style="display:flex;gap:2px;align-items:flex-end">${bars}</div></div>` +
    conflictHtml +
    heldHtml +
    `<div style="max-height:38vh;overflow:auto">${upcoming || `<p class="hint">No upcoming enabled schedule runs.</p>`}</div>` +
    `<button type="button" class="opt" id="calCloseBtn" style="margin-top:8px">Close</button>`
  );
}

export function renderCommitmentsHtml(items = []) {
  const rows = items
    .map(
      (c) =>
        `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:6px">` +
        `<span style="${c.done ? "text-decoration:line-through;opacity:.6" : ""}"><b>${esc(c.text)}</b><div class="hint">Due: ${esc(c.dueHint)}</div></span>` +
        (!c.done ? `<button type="button" class="smBtn" data-cm-done="${esc(c.id)}">Done</button>` : `<small>✓</small>`) +
        `</div>`,
    )
    .join("");
  return (
    `<h3>🤝 Commitments &amp; Follow-Ups</h3>` +
    `<div style="display:flex;gap:6px;margin:6px 0">` +
    `<input id="cmIn" class="uxInput" placeholder="e.g. I have a dentist meeting Friday" style="flex:1">` +
    `<button type="button" class="opt" id="cmAddBtn">+ Track</button></div>` +
    `<div style="max-height:50vh;overflow:auto">${rows || `<p class="hint">No active commitments tracked yet.</p>`}</div>` +
    `<button type="button" class="opt" id="cmCloseBtn" style="margin-top:8px">Close</button>`
  );
}

export function renderDlqAndHeldHtml(items = [], held = []) {
  const heldRows = held
    .map(
      (s) =>
        `<div style="border:1px solid #38bdf8;border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:6px">` +
        `<span><b>${esc(s.name)}</b> <small>[held]</small><div class="hint">${esc(s.heldStep || "")}</div></span>` +
        `<button type="button" class="smBtn" data-dh-resume="${esc(s.id)}">Approve &amp; Resume</button></div>`,
    )
    .join("");
  const dlqRows = items
    .map(
      (d) =>
        `<div style="border:1px solid #f59e0b;border-radius:8px;padding:8px;margin:6px 0">` +
        `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px">` +
        `<span><b>${esc(d.name)}</b> <small>[${esc(d.kind)}]</small></span>` +
        `<button type="button" class="smBtn" data-dlq-pop="${esc(d.id)}">Dismiss</button></div>` +
        `<div class="hint">${esc(d.reason)}</div></div>`,
    )
    .join("");
  return (
    `<h3>🧰 Held Runs &amp; Dead-Letter Queue</h3>` +
    `<div style="max-height:55vh;overflow:auto">${heldRows}${dlqRows || (!heldRows ? `<p class="hint">All clear — no held runs or failed dead letters.</p>` : "")}</div>` +
    `<button type="button" class="opt" id="dhCloseBtn" style="margin-top:8px">Close</button>`
  );
}

/** Visual multi-bot handoff pipeline builder (C-014, #125). */
export function renderHandoffBuilderHtml(steps = [], bots = []) {
  const botOpts = (selectedId) =>
    bots
      .map(
        (b) =>
          `<option value="${esc(b.id)}"${b.id === selectedId ? " selected" : ""}>${esc(b.name)}</option>`,
      )
      .join("");
  const rows = steps
    .map(
      (st, idx) =>
        `<div data-hf-row="${idx}" style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
        `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">` +
        `<b>Step ${idx + 1}</b>` +
        `<select class="uxInput" data-hf-bot="${idx}">${botOpts(st.botId)}</select>` +
        `<select class="uxInput" data-hf-op="${idx}">` +
        ["sequential", "forEach", "switch", "merge"]
          .map((op) => `<option value="${op}"${st.op === op ? " selected" : ""}>${op}</option>`)
          .join("") +
        `</select>` +
        `<input class="uxInput" data-hf-cond="${idx}" value="${esc(st.condition || "")}" placeholder="Condition (optional)" style="flex:1;min-width:120px">` +
        `<button type="button" class="smBtn" data-hf-del="${idx}">×</button></div>` +
        `<input class="uxInput" data-hf-tpl="${idx}" value="${esc(st.template || "{{prev.text}}")}" placeholder="Prompt template (supports {{prev.json.*}})" style="width:100%;margin-top:6px;box-sizing:border-box">` +
        `</div>`,
    )
    .join("");
  return (
    `<h3>🔀 Multi-Bot Handoff Builder</h3>` +
    `<p class="hint">Chain bots sequentially, fan out with forEach, branch with switch, or merge results using <code>{{prev.json.*}}</code>.</p>` +
    `<div id="hfSteps">${rows || `<p class="hint">No steps yet — click + Add Step.</p>`}</div>` +
    `<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">` +
    `<button type="button" class="opt" id="hfAddBtn">+ Add Step</button>` +
    `<button type="button" class="opt on" id="hfSaveBtn">Save Pipeline</button>` +
    `<button type="button" class="opt" id="hfCloseBtn">Close</button></div>`
  );
}

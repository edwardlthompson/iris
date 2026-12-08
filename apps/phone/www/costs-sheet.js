/** Costs sheet: Budget guardrails and the Spend & Usage Leaderboard in one Settings menu. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { esc } from "./rich-markdown.js";

const WINDOWS = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
  { key: "all", label: "All Recorded History" },
];

const CATS = [
  { key: "models", label: "Models" },
  { key: "repos", label: "Repos" },
  { key: "sources", label: "Sources" },
  { key: "workflows", label: "Workflows" },
  { key: "tools", label: "Tools" },
  { key: "turns", label: "Turns" },
  { key: "budget", label: "Budget" },
  { key: "bench", label: "Benchmarks" },
];

const CAT_TITLES = {
  models: "Model / Cost / Usage / Performance Leaderboard",
  repos: "Repo / Cost / Usage / Performance Leaderboard",
  sources: "Source / Cost / Usage / Performance Leaderboard",
  workflows: "Workflow / Cost / Usage / Performance Leaderboard",
  tools: "Tool / Cost / Usage / Performance Leaderboard",
  turns: "Turns / Cost / Usage / Performance Leaderboard",
  budget: "Budget Guardrails & Savings",
  bench: "Iris Self-Benchmarking (Empirical Pass Rate & Avg Cost)",
};

const fmtUsd = (n) => `$${Number(n || 0).toFixed(Number(n || 0) < 1 && Number(n || 0) > 0 ? 3 : 2)}`;
const fmtInt = (n) => Number(n || 0).toLocaleString("en-US");
const fmtPct = (n) => `${Number(n || 0).toFixed(1)}%`;

/** Budget guardrails section (formerly the standalone Budget sheet). */
export function budgetSectionHtml(summary = {}, replay = null) {
  const cfg = summary.config || {
    monthlyCapUsd: 25,
    softThrottlePct: 80,
    quietHours: { enabled: false, startHour: 23, endHour: 7 },
  };
  const spent = Number(summary.spentUsd || 0).toFixed(2);
  const cap = cfg.monthlyCapUsd > 0 ? `$${cfg.monthlyCapUsd}` : "No cap";
  const saved = Number(summary.savedUsd30d || 0).toFixed(2);
  const pctUsed = Math.min(100, Math.max(0, Number(summary.pctUsed || 0)));
  const qh = cfg.quietHours || { enabled: false, startHour: 23, endHour: 7 };
  const pending = Number(summary.digestPending || 0);
  const streak = Number(replay?.streakDays ?? summary.streakDays ?? 0);

  const capBtns = [10, 25, 50, 100, 0]
    .map(
      (n) =>
        `<button type="button" class="opt uxInlineBtn${cfg.monthlyCapUsd === n ? " on" : ""}" data-cap="${n}">${n === 0 ? "No cap" : `$${n}`}</button>`,
    )
    .join("");

  const replayBox = replay
    ? `<div class="uxReplayCard" role="status">` +
      `<div class="setLine"><b>Transcript replay</b> ${Number(replay.turns || 0)} turns analyzed</div>` +
      `<div class="setLine">Max baseline: <b>$${Number(replay.maxUsd || 0).toFixed(2)}</b> · Iris ladder: <b>$${Number(replay.ladderUsd || 0).toFixed(2)}</b></div>` +
      `<div class="setLine">Estimated savings: <b>$${Number(replay.savedUsd || 0).toFixed(2)} (${Number(replay.savedPct || 0)}%)</b></div>` +
      `</div>`
    : "";

  return (
    `<p class="hint">Budget keeps paid model spend in check: caps, savings, quiet hours and transcript replay in one place.</p>` +
    `<div class="uxSectionHead">This month</div>` +
    `<div class="setGuide">` +
    `<div class="uxSplitRow"><span><b>Spent</b> $${spent} of ${esc(cap)} (${pctUsed}%)</span>` +
    (streak > 0 ? `<span class="uxBadge ok">${streak}d savings streak</span>` : "") +
    `</div>` +
    `<div class="uxMeter" role="progressbar" aria-valuenow="${pctUsed}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pctUsed}%"></span></div>` +
    (summary.throttled ? `<div class="setLine"><b>Budget saver ON</b> Auto is using Savings models</div>` : "") +
    `</div>` +
    `<div class="uxSectionHead">Monthly spend cap</div>` +
    `<p class="hint">Tap a cap. At ${cfg.softThrottlePct}% of it, Auto switches to the cheapest good models until the month resets.</p>` +
    `<div class="uxCapRow">${capBtns}</div>` +
    `<div class="uxSectionHead">Savings</div>` +
    `<div class="setGuide">` +
    `<div class="setLine"><b>Saved (30 days)</b> ~$${saved} over ${summary.turns30d ?? 0} turns, compared with always using the top model</div>` +
    `</div>` +
    `<p class="hint">Replay reads this PC's local agent transcripts and prices them both ways: top model every turn vs the Iris ladder.</p>` +
    `<button type="button" class="opt uxSecondaryBtn" data-cost-replay><span class="lbl">Replay transcripts (top model vs Iris)</span></button>` +
    replayBox +
    `<div class="uxSectionHead">Quiet hours</div>` +
    `<div class="setGuide">` +
    `<div class="setLine"><b>Status</b> ${qh.enabled ? `On (${qh.startHour}:00 – ${qh.endHour}:00)` : "Off"}</div>` +
    `</div>` +
    `<p class="hint">Overnight scheduled runs queue into one Morning Digest instead of waking you.</p>` +
    `<button type="button" class="opt" data-qh-toggle><span class="lbl">${qh.enabled ? "Turn Quiet Hours Off" : "Turn Quiet Hours On (11 PM – 7 AM)"}</span></button>` +
    (pending > 0
      ? `<button type="button" class="opt" data-flush><span class="lbl">View Morning Digest (${pending} queued)</span></button>`
      : "") +
    `<div class="uxSectionHead">Setup</div>` +
    `<div class="dkActions">` +
    `<button type="button" class="opt dkBtn" data-onboard>Quick-Start Setup</button>` +
    `<button type="button" class="opt dkBtn" data-import-open>Open Import</button>` +
    `</div>`
  );
}

function windowLabel(win) {
  return WINDOWS.find((w) => w.key === win)?.label || "Weekly";
}

function statsHtml(report, win) {
  const stats = report?.stats?.[win] || {};
  const fields = [
    ["Total Cost", fmtUsd(stats.costUsd)],
    ["Turns / Runs", `${fmtInt(stats.turns)} / ${fmtInt(stats.runs)}`],
    ["Tokens", fmtInt(stats.tokens)],
    ["Cache Read", fmtInt(stats.cacheRead)],
    ["Cache Write", fmtInt(stats.cacheWrite)],
  ];
  return `<div class="costLbStats">` +
    fields
      .map(([k, v]) => `<div class="costLbStat"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`)
      .join("") +
    `</div>`;
}

function categoryTableHtml(report, win, cat) {
  if (cat === "bench") {
    const entries = Object.entries(report?.selfBench || {});
    if (!entries.length) {
      return `<div class="mdTable costLbTable"><table><thead><tr><th>Model</th><th class="num">Runs</th><th class="num">Pass Rate</th><th class="num">Avg Steps</th><th class="num">Avg Cost</th></tr></thead><tbody><tr><td class="empty" colspan="5">No recorded Iris harness benchmark runs yet.</td></tr></tbody></table></div>`;
    }
    const bRows = entries
      .sort((a, b) => (b[1].passRate ?? 0) - (a[1].passRate ?? 0))
      .map(
        ([id, s]) =>
          `<tr><td>${esc(id)}</td><td class="num">${s.runs || 0}</td><td class="num">${Math.round((s.passRate || 0) * 100)}%</td><td class="num">${s.avgSteps || 0}</td><td class="num">${esc(fmtUsd(s.avgCostUsd))}</td></tr>`,
      )
      .join("");
    return `<div class="mdTable costLbTable"><table><thead><tr><th>Model</th><th class="num">Runs</th><th class="num">Pass Rate</th><th class="num">Avg Steps</th><th class="num">Avg Cost</th></tr></thead><tbody>${bRows}</tbody></table></div>`;
  }
  const catData = report?.breakdowns?.[win] || {};
  const rowMap = {
    models: catData.by_model || [],
    repos: catData.by_repo || [],
    sources: catData.by_source || [],
    workflows: catData.by_workflow || [],
    tools: catData.by_tool || [],
    turns: catData.turns || [],
    budget: catData.budget || [],
  };
  const rows = rowMap[cat] || [];
  const head =
    cat === "turns"
      ? ["Turn", "Cost", "Tokens", "Model"]
      : cat === "budget"
        ? ["Period", "Spent", "Cap", "Saved"]
        : ["Name", "Cost", "Turns", "Tokens"];
  const cols = head.length;
  if (!rows.length) {
    return `<div class="mdTable costLbTable"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody><tr><td class="empty" colspan="${cols}">No recorded activity for this window.</td></tr></tbody></table></div>`;
  }
  const body = rows
    .map((r) => {
      if (cat === "turns") {
        return `<tr><td>${esc(r.label ?? r.turn ?? "")}</td><td class="num">${esc(fmtUsd(r.costUsd))}</td><td class="num">${esc(fmtInt(r.tokens))}</td><td>${esc(r.model ?? "")}</td></tr>`;
      }
      if (cat === "budget") {
        return `<tr><td>${esc(r.label ?? r.period ?? "")}</td><td class="num">${esc(fmtUsd(r.spentUsd))}</td><td class="num">${esc(fmtUsd(r.capUsd))}</td><td class="num">${esc(fmtUsd(r.savedUsd))}</td></tr>`;
      }
      return `<tr><td>${esc(r.label ?? r.name ?? "")}</td><td class="num">${esc(fmtUsd(r.costUsd))}</td><td class="num">${esc(fmtInt(r.turns))}</td><td class="num">${esc(fmtInt(r.tokens))}</td></tr>`;
    })
    .join("");
  return `<div class="mdTable costLbTable"><table><thead><tr>${head.map((h, i) => `<th${i > 0 ? ' class="num"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function leaderboardSectionHtml(report, win, cat) {
  const winTabs = WINDOWS.map(
    (w) => `<button type="button" class="costLbTab${win === w.key ? " on" : ""}" data-win="${w.key}">${esc(w.label)}</button>`,
  ).join("");
  const catTabs = CATS.map(
    (c) => `<button type="button" class="costLbSubTab${cat === c.key ? " on" : ""}" data-cat="${c.key}">${esc(c.label)}</button>`,
  ).join("");
  return (
    `<div class="costLbHead"><div><h3 class="costLbTitle">Spend &amp; Usage Leaderboard</h3><div class="costLbSub">${esc(windowLabel(win))} window · updated on refresh</div></div><button type="button" class="opt uxInlineBtn" data-costs-refresh>Refresh</button></div>` +
    `<div class="costLbTabs">${winTabs}</div>` +
    statsHtml(report, win) +
    `<div class="costLbSubTabs">${catTabs}</div>` +
    `<div class="uxSectionHead">${esc(CAT_TITLES[cat] || "Leaderboard")}</div>` +
    categoryTableHtml(report, win, cat)
  );
}

/**
 * One Costs sheet with two top-level tabs: Budget (guardrails, savings, quiet hours) and Leaderboard
 * (spend/usage breakdowns). Both live in the Settings menu; the coding chat strip no longer has a Costs entry.
 */
export function showCostsSheet(
  summary = {},
  report = null,
  { activeTab = "budget", win = "weekly", cat = "models", actions = {}, onRefresh, onStateChange } = {},
) {
  const replay = actions.replay || null;
  const tabs = [
    ["budget", "Budget"],
    ["leaderboard", "Leaderboard"],
  ]
    .map(([k, label]) => `<button type="button" class="costLbTab${activeTab === k ? " on" : ""}" data-costs-tab="${k}">${esc(label)}</button>`)
    .join("");
  const body =
    activeTab === "leaderboard"
      ? leaderboardSectionHtml(report, win, cat)
      : `<p class="hint">Budget keeps paid model spend in check. Iris tracks what this month's runs cost, eases off before the cap, and shows what routing saved.</p>` +
        budgetSectionHtml(summary, replay);
  openSheet(
    `<h3>Costs</h3>` +
      `<div class="costLbTabs" id="costsRoot">${tabs}</div>` +
      body +
      closeButtonHtml(),
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest(
      "[data-costs-tab],[data-win],[data-cat],[data-costs-refresh],[data-cap],[data-qh-toggle],[data-flush],[data-onboard],[data-import-open],[data-cost-replay],[data-close]",
    );
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.costsTab) {
      const next = { activeTab: t.dataset.costsTab, win, cat };
      onStateChange?.(next);
      return showCostsSheet(summary, report, { ...next, actions, onRefresh, onStateChange });
    }
    if (t.dataset.win) {
      const next = { activeTab: "leaderboard", win: t.dataset.win, cat };
      onStateChange?.(next);
      return showCostsSheet(summary, report, { ...next, actions, onRefresh, onStateChange });
    }
    if (t.dataset.cat) {
      const next = { activeTab: "leaderboard", win, cat: t.dataset.cat };
      onStateChange?.(next);
      return showCostsSheet(summary, report, { ...next, actions, onRefresh, onStateChange });
    }
    if (t.hasAttribute("data-costs-refresh")) return onRefresh?.();
    if (t.dataset.cap != null) return actions.onSave?.({ monthlyCapUsd: Number(t.dataset.cap) });
    if (t.hasAttribute("data-qh-toggle")) {
      const cfg = summary.config || {};
      const qh = cfg.quietHours || { enabled: false, startHour: 23, endHour: 7 };
      return actions.onSave?.({
        quietHours: { enabled: !qh.enabled, startHour: qh.startHour ?? 23, endHour: qh.endHour ?? 7 },
      });
    }
    if (t.hasAttribute("data-cost-replay")) return actions.onCostReplay?.();
    if (t.hasAttribute("data-import-open")) return actions.onImport?.();
    if (t.hasAttribute("data-flush")) {
      closeSheet();
      return actions.onFlushDigest?.();
    }
    if (t.hasAttribute("data-onboard")) {
      closeSheet();
      actions.onQuickStart?.();
    }
  };
}

/** Is the unified Costs sheet currently on screen? */
export function costsSheetShown() {
  return !!document.querySelector("#sheet.open #costsRoot");
}

/** Legacy exports kept so older callers/tests can still import the pure HTML builders. */
export function budgetSheetHtml(summary = {}, replay = null) {
  return `<h3>Budget</h3><p class="hint">Budget keeps paid model spend in check.</p>` + budgetSectionHtml(summary, replay) + closeButtonHtml();
}

export function showBudgetSheet(summary = {}, actions = {}, replay = null) {
  return showCostsSheet(summary, null, { activeTab: "budget", actions: { ...actions, replay } });
}

/** Two Settings menus, each its own sheet: Budget (guardrails, savings, quiet hours) and Leaderboard (spend and usage). */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import { esc } from "./rich-markdown.js";
import { BREAKDOWN_COLUMNS, breakdownHtml } from "./cost-breakdown-html.js";
import { cleanDailyCap, cloudPathMeters, cloudSpendState, stopAndSwitchNotice } from "./cloud-budget-model.js";
import { DEFAULT_SORT, nextSort, sortArrow, sortRows } from "./table-sort.js";

/** The sort each leaderboard table is in: keyed by table ("cat", "byModel", "byEffort"). Empty means cost, largest first. */
let costSorts = {};

/** How each column of the category table is read, for sorting. Tokens follow the table's own rule. */
const CAT_COLUMNS = {
  name: { kind: "text", value: (r) => r.targetLabel || r.targetId || "" },
  cost: { kind: "num", value: (r) => Number(r.costUsd || 0) },
  turns: { kind: "num", value: (r) => Number(r.turns || 0) },
  tokens: { kind: "num", value: (r) => Number(r.tokens ?? (Number(r.inputTokens || 0) + Number(r.outputTokens || 0))) },
};

/** A column title that sorts its table. The active column shows its direction, and aria-sort says the same. */
function sortHeadHtml(table, key, label, sort, num) {
  const active = sort && sort.key === key ? sort : null;
  const aria = active ? (active.dir === "asc" ? "ascending" : "descending") : "none";
  return (
    `<th${num ? ' class="num"' : ""} aria-sort="${aria}"><button type="button" class="costLbSortBtn" ` +
    `data-sort-table="${table}" data-sort="${key}">${esc(label)}${sortArrow(sort, key)}</button></th>`
  );
}

const WINDOWS = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
  { key: "all", label: "All Recorded History" },
];

/** The spend categories the host reports (packages/host/src/cost-ledger.ts). */
const HOST_SPEND_CATS = ["repos", "chats", "bots", "images"];

/** The spend categories, then Iris's own benchmarks. */
const CATS = [
  { key: "repos", label: "Repos" },
  { key: "chats", label: "Chats" },
  { key: "bots", label: "Bots" },
  { key: "images", label: "Image Generator" },
  { key: "bench", label: "Benchmarks" },
];

const CAT_TITLES = {
  repos: "Repo / Cost / Usage Leaderboard",
  chats: "Chat / Cost / Usage Leaderboard",
  bots: "Bot / Cost / Usage Leaderboard",
  images: "Image Generator / Cost / Usage Leaderboard",
  bench: "Iris Self-Benchmarking (Empirical Pass Rate & Avg Cost)",
};

/** The title of each menu. Budget and Leaderboard are separate sheets, opened from Settings. */
const MENU_TITLES = { budget: "Budget", leaderboard: "Leaderboard" };

const fmtUsd = (n) => `$${Number(n || 0).toFixed(Number(n || 0) < 1 && Number(n || 0) > 0 ? 3 : 2)}`;
const fmtInt = (n) => Number(n || 0).toLocaleString("en-US");
const fmtPct = (n) => `${Number(n || 0).toFixed(1)}%`;

/** The daily cloud cap buttons. Zero means no cap. */
const CLOUD_CAP_CHOICES = [0, 1, 5, 10, 25];

/**
 * The cloud part of the Budget tab (BUILD_PLAN #30): today's cloud spend, one meter per cloud path, the near-cap notice
 * with Switch to Local (only while Cloud mode is on), and the daily cap. The cap is saved on this phone.
 */
function cloudSectionHtml(summary, cloud) {
  const today = summary.cloudToday || {};
  const spent = Math.max(0, Number(today.spentUsd) || 0);
  const cap = cleanDailyCap(cloud.capUsd);
  const state = cloudSpendState({ spentUsd: spent, capUsd: cap });
  const notice = cloud.modeOn === true ? stopAndSwitchNotice({ spentUsd: spent, capUsd: cap }) : { show: false };
  const paths = cloudPathMeters(today.paths, cap);
  const head =
    cap === null
      ? `<b>Cloud today</b> ${fmtUsd(spent)} · no daily cap`
      : `<b>Cloud today</b> ${fmtUsd(spent)} of $${cap} (${state.pct}%)`;
  const capMeter =
    cap === null
      ? ""
      : `<div class="uxMeter" role="progressbar" aria-label="Share of today's cloud cap used" aria-valuenow="${state.pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${state.pct}%"></span></div>`;
  const pathRows = paths.length
    ? paths
        .map((p) => {
          const width = cap === null ? p.sharePct : p.pct;
          const share = cap === null ? `${p.sharePct}% of cloud spend` : `${p.pct}% of cap`;
          return (
            `<div class="setLine"><b>${esc(p.label)}</b> ${fmtUsd(p.usd)} · ${fmtInt(p.tokens)} tokens · ${share}</div>` +
            `<div class="uxMeter" role="progressbar" aria-label="${esc(p.label)}" aria-valuenow="${width}" aria-valuemin="0" aria-valuemax="100"><span style="width:${width}%"></span></div>`
          );
        })
        .join("")
    : `<div class="setLine">No cloud spend today.</div>`;
  const noticeBox = notice.show
    ? `<div class="uxNotice" role="status"><p class="hint">${esc(notice.text)}</p>` +
      `<button type="button" class="opt uxInlineBtn" data-cloud-local>Switch to Local</button></div>`
    : "";
  const capBtns = CLOUD_CAP_CHOICES.map((n) => {
    const on = cap === null ? n === 0 : cap === n;
    return `<button type="button" class="opt uxInlineBtn${on ? " on" : ""}" data-cloud-cap="${n}">${n === 0 ? "No cap" : `$${n}`}</button>`;
  }).join("");
  return (
    `<div class="uxSectionHead">Cloud today</div>` +
    `<div class="setGuide">` +
    `<div class="setLine">${head}</div>` +
    capMeter +
    noticeBox +
    pathRows +
    `</div>` +
    `<div class="uxSectionHead">Daily cloud cap</div>` +
    `<p class="hint">Cloud prompts stop once today's cloud spend reaches this cap. The cap is saved on this phone and sent with each cloud prompt.</p>` +
    `<div class="uxCapRow">${capBtns}</div>`
  );
}

/** Budget guardrails section (formerly the standalone Budget sheet). */
export function budgetSectionHtml(summary = {}, replay = null, cloud = {}) {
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
      `<div class="setLine">Expensive baseline: <b>$${Number(replay.maxUsd || 0).toFixed(2)}</b> · Iris ladder: <b>$${Number(replay.ladderUsd || 0).toFixed(2)}</b></div>` +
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
    cloudSectionHtml(summary, cloud || {}) +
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

/** The window's totals as the host sends them: windows[win].totals. */
function windowTotals(report, win) {
  const t = report?.windows?.[win]?.totals || {};
  return {
    costUsd: Number(t.costUsd || 0),
    turns: Number(t.turns || 0),
    tokens: t.tokens ?? (Number(t.inputTokens || 0) + Number(t.outputTokens || 0)),
  };
}

function statsHtml(report, win) {
  const t = windowTotals(report, win);
  const fields = [
    ["Total Cost", fmtUsd(t.costUsd)],
    ["Turns / Runs", fmtInt(t.turns)],
    ["Tokens", fmtInt(t.tokens)],
  ];
  return `<div class="costLbStats">` +
    fields
      .map(([k, v]) => `<div class="costLbStat"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`)
      .join("") +
    `</div>`;
}

function categoryTableHtml(report, win, cat, sorts = costSorts) {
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
  const rows = HOST_SPEND_CATS.includes(cat) ? report?.windows?.[win]?.[cat] || [] : [];
  const head = ["Name", "Cost", "Turns", "Tokens"];
  if (!rows.length) {
    return `<div class="mdTable costLbTable"><table><thead><tr>${head.map((h, i) => `<th${i > 0 ? ' class="num"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody><tr><td class="empty" colspan="${head.length}">No recorded activity for this window.</td></tr></tbody></table></div>`;
  }
  const sort = sorts?.cat || DEFAULT_SORT;
  const body = sortRows(rows, sort, CAT_COLUMNS)
    .map((r) => {
      const tokens = r.tokens ?? (Number(r.inputTokens || 0) + Number(r.outputTokens || 0));
      const models = Array.isArray(r.models) && r.models.length ? `<div class="hint">${esc(r.models.slice(0, 3).join(", "))}</div>` : "";
      return `<tr><td>${esc(r.targetLabel || r.targetId || "")}${models}</td><td class="num">${esc(fmtUsd(r.costUsd))}</td><td class="num">${esc(fmtInt(r.turns))}</td><td class="num">${esc(fmtInt(tokens))}</td></tr>`;
    })
    .join("");
  const cols =
    sortHeadHtml("cat", "name", "Name", sort, false) +
    sortHeadHtml("cat", "cost", "Cost", sort, true) +
    sortHeadHtml("cat", "turns", "Turns", sort, true) +
    sortHeadHtml("cat", "tokens", "Tokens", sort, true);
  return `<div class="mdTable costLbTable"><table><thead><tr>${cols}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function leaderboardSectionHtml(report, win, cat, sorts = costSorts) {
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
    categoryTableHtml(report, win, cat, sorts) +
    breakdownHtml(report?.windows?.[win], { esc, fmtUsd, fmtInt, sorts })
  );
}

/** Opens one menu: the Budget sheet or the Leaderboard sheet. Each has its own key, so Back returns to Settings. */
export function showCostsSheet(
  summary = {},
  report = null,
  { activeTab = "budget", win = "weekly", cat = "repos", actions = {}, onRefresh, onStateChange, cloud = {} } = {},
) {
  const replay = actions.replay || null;
  const isLeaderboard = activeTab === "leaderboard";
  const body = isLeaderboard
    ? leaderboardSectionHtml(report, win, cat)
    : `<p class="hint">Budget keeps paid model spend in check. Iris tracks what this month's runs cost, eases off before the cap, and shows what routing saved.</p>` +
      budgetSectionHtml(summary, replay, cloud);
  openSheet(
    `<h3>${MENU_TITLES[isLeaderboard ? "leaderboard" : "budget"]}</h3>` +
      `<div id="costsRoot">${body}</div>` +
      closeButtonHtml(),
    { key: activeTab },
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest(
      "[data-win],[data-cat],[data-sort-table],[data-costs-refresh],[data-cap],[data-cloud-cap],[data-cloud-local],[data-qh-toggle],[data-flush],[data-onboard],[data-import-open],[data-cost-replay],[data-close]",
    );
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.sortTable) {
      // A column title: a first click sorts by that column, the next click on it reverses the order.
      const table = t.dataset.sortTable;
      const key = t.dataset.sort;
      const kind = (table === "cat" ? CAT_COLUMNS : BREAKDOWN_COLUMNS)[key]?.kind || "num";
      costSorts = { ...costSorts, [table]: nextSort(costSorts[table] || DEFAULT_SORT, key, kind) };
      return showCostsSheet(summary, report, { activeTab: "leaderboard", win, cat, actions, onRefresh, onStateChange, cloud });
    }
    if (t.dataset.win) {
      const next = { activeTab: "leaderboard", win: t.dataset.win, cat };
      onStateChange?.(next);
      return showCostsSheet(summary, report, { ...next, actions, onRefresh, onStateChange, cloud });
    }
    if (t.dataset.cat) {
      const next = { activeTab: "leaderboard", win, cat: t.dataset.cat };
      onStateChange?.(next);
      return showCostsSheet(summary, report, { ...next, actions, onRefresh, onStateChange, cloud });
    }
    if (t.hasAttribute("data-costs-refresh")) return onRefresh?.();
    if (t.dataset.cap != null) return actions.onSave?.({ monthlyCapUsd: Number(t.dataset.cap) });
    if (t.dataset.cloudCap != null) return actions.onCloudCap?.(Number(t.dataset.cloudCap));
    if (t.hasAttribute("data-cloud-local")) return actions.onCloudLocal?.();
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

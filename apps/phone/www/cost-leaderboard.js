import { openSheet } from "./shell.js";
import { esc } from "./rich-markdown.js";

const WINDOWS = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
  { key: "all", label: "All Recorded History" },
];

const CATEGORIES = [
  { key: "repos", label: "Repos" },
  { key: "chats", label: "Chats" },
  { key: "bots", label: "Bots" },
  { key: "images", label: "Image Generator" },
];

let activeWin = "all";
let activeCat = "repos";

function fmtUsd(v) {
  const n = Number(v || 0);
  if (n > 0 && n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

function fmtTok(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return String(v);
}

function renderInner(report) {
  const win = report?.windows?.[activeWin] || {
    totals: { costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0, tokens: 0 },
    byModel: [],
    byEffort: [],
    repos: [],
    chats: [],
    bots: [],
    images: [],
  };
  const rows = win[activeCat] || [];
  const totTok = win.totals?.tokens ?? ((win.totals?.inputTokens || 0) + (win.totals?.outputTokens || 0));

  const winTabs = WINDOWS.map(
    (w) =>
      `<button type="button" class="costLbTab${w.key === activeWin ? " on" : ""}" data-win="${w.key}">${esc(w.label)}</button>`,
  ).join("");

  const catTabs = CATEGORIES.map((c) => {
    const count = (win[c.key] || []).length;
    return `<button type="button" class="costLbSubTab${c.key === activeCat ? " on" : ""}" data-cat="${c.key}">${esc(c.label)} <span class="costLbCnt">${count}</span></button>`;
  }).join("");

  const bodyRows = rows.length
    ? rows
        .map((r, idx) => {
          const rank = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
          const tok = (r.inputTokens || 0) + (r.outputTokens || 0);
          const models = r.models?.length ? `<div class="costLbModels">${esc(r.models.slice(0, 3).join(", "))}</div>` : "";
          return `<tr>
            <td class="costLbRank">${rank}</td>
            <td><div class="costLbName">${esc(r.targetLabel || r.targetId)}</div>${models}</td>
            <td class="num">${r.turns || 0}</td>
            <td class="num">${fmtTok(tok)}</td>
            <td class="num costLbUsd">${fmtUsd(r.costUsd)}</td>
          </tr>`;
        })
        .join("")
    : `<tr><td colspan="5" class="costLbEmpty">No recorded ${esc(activeCat)} spend in this window yet.</td></tr>`;

  return `
    <div id="costLbRoot" class="costLbRoot">
      <div class="costLbHead">
        <div>
          <h3 class="costLbTitle">Spend &amp; Usage Leaderboard</h3>
          <div class="costLbSub">Persisted on host across reloads &amp; app versions</div>
        </div>
        <button type="button" id="costLbRefresh" class="botsGhostBtn">Refresh</button>
      </div>
      <div class="costLbTabs" role="tablist">${winTabs}</div>
      <div class="costLbStats">
        <div class="costLbStat"><span>Total Cost</span><strong>${fmtUsd(win.totals?.costUsd)}</strong></div>
        <div class="costLbStat"><span>Turns / Runs</span><strong>${win.totals?.turns || 0}</strong></div>
        <div class="costLbStat"><span>Tokens</span><strong>${fmtTok(totTok)}</strong></div>
      </div>
      <div class="costLbSubTabs" role="tablist">${catTabs}</div>
      <div class="mdTableWrap">
        <table class="mdTable costLbTable">
          <thead><tr><th>Rank</th><th>Target</th><th class="num">Turns</th><th class="num">Tokens</th><th class="num">Cost</th></tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
    </div>
  `;
}

export function showCostLeaderboardSheet(report, { onRefresh } = {}) {
  openSheet(renderInner(report));
  const bind = () => {
    const root = document.getElementById("costLbRoot");
    if (!root) return;
    root.querySelectorAll("[data-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeWin = btn.dataset.win || "all";
        showCostLeaderboardSheet(report, { onRefresh });
      });
    });
    root.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCat = btn.dataset.cat || "repos";
        showCostLeaderboardSheet(report, { onRefresh });
      });
    });
    root.querySelector("#costLbRefresh")?.addEventListener("click", () => onRefresh?.());
  };
  bind();
}

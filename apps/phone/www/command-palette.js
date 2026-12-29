/** Ctrl+K Command Palette (Settings-style emoji submenus + instant search) & audio chime profiles. */
import { closeSheet, openSheet } from "./shell.js";
import { menuRowHtml, sheetHeadHtml } from "./ui-primitives.js";

const GROUP_ICONS = {
  "Execution & Performance": ["⚡", "Models, modes, arena & defaults"],
  "Sessions & Recovery": ["🗂️", "Checkpoints, resume, subagents & search"],
  "Workspace & Sharing": ["🛠️", "Shell, worktrees, loops, vim & voice"],
  "Diagnostics & Evals": ["📊", "Traces, regressions & statusline"],
};

const CMD_ICONS = {
  "Planner / Executor models": "🧠",
  "Custom Modes": "🎭",
  "Multi-Model Arena": "⚔️",
  "Reset Coding Tools to Defaults": "♻️",
  "Step Checkpoints": "⏪",
  "Resume Interrupted Run": "▶️",
  "Team Task Board": "📋",
  "Subagent Threads": "🤖",
  "Goal Runs": "🎯",
  "Search All Threads": "🔍",
  "Side question (no interrupt)": "💬",
  "Shell History": "🖥️",
  "Git Worktrees": "🌳",
  "Workspace Packages": "📦",
  "Active Loops": "🔁",
  "Toggle Vim input mode": "⌨️",
  "Share live read-only link": "🔗",
  "Voice Coding Mode": "🎙️",
  "Execution Traces (OTel)": "📈",
  "Eval Regressions": "🧪",
  Statusline: "📌",
};

const iconForCmd = (label) => {
  if (CMD_ICONS[label]) return CMD_ICONS[label];
  if (/keep-going|keep going/i.test(label)) return "🏃";
  if (/fast mode/i.test(label)) return "⚡";
  if (/auto-commit/i.test(label)) return "💾";
  return "🔧";
};

export function openCommandPalette(commands = []) {
  let activeGroup = null;
  const groups = [];
  const byGroup = new Map();
  for (const c of commands) {
    const g = c.group || "Other";
    if (!byGroup.has(g)) {
      byGroup.set(g, []);
      groups.push(g);
    }
    byGroup.get(g).push(c);
  }

  const filterVisible = (q) => {
    const needle = String(q || "").trim().toLowerCase();
    return commands.filter(
      (c) =>
        !needle ||
        c.label.toLowerCase().includes(needle) ||
        (c.desc && c.desc.toLowerCase().includes(needle)) ||
        (c.group && c.group.toLowerCase().includes(needle)),
    );
  };

  const renderRows = (list) =>
    list
      .map((c, i) =>
        menuRowHtml({
          icon: iconForCmd(c.label),
          label: c.label,
          hint: c.desc || "",
          attrs: `data-cmd-idx="${i}"`,
          chevron: true,
        }),
      )
      .join("");

  const renderBody = (q) => {
    const needle = String(q || "").trim();
    if (needle) return { html: renderRows(filterVisible(needle)), list: filterVisible(needle), mode: "search" };
    if (activeGroup && byGroup.has(activeGroup)) {
      const items = byGroup.get(activeGroup);
      return { html: renderRows(items), list: items, mode: "group" };
    }
    const html = groups
      .map((g) => {
        const items = byGroup.get(g) || [];
        const [icon, fallbackHint] = GROUP_ICONS[g] || ["🔧", "Commands"];
        return menuRowHtml({
          icon,
          label: g,
          hint: `${items.length} ${items.length === 1 ? "command" : "commands"} · ${fallbackHint}`,
          attrs: `data-cmd-group="${g.replace(/"/g, "&quot;")}"`,
          chevron: true,
        });
      })
      .join("");
    return { html, list: [], mode: "root" };
  };

  const paint = (query = "", { fromRoot = false } = {}) => {
    const inGroup = Boolean(activeGroup && !query.trim());
    const title = inGroup ? activeGroup : "Commands";
    const sub = inGroup ? "Tap ← to see all groups" : "Browse by group or type to filter";
    const { html, list } = renderBody(query);
    const levelKey = inGroup ? `cmd-palette:${activeGroup}` : "cmd-palette";
    const redraw = inGroup
      ? () => paint("", { fromRoot: false })
      : () => {
          activeGroup = null;
          paint("", { fromRoot: true });
        };
    openSheet(
      sheetHeadHtml({ title, back: inGroup, subtitle: sub }) +
        `<input id="cmdPalIn" class="uxInput" value="${query.replace(/"/g, "&quot;")}" placeholder="Filter commands (Ctrl+K)…" aria-label="Commands filter">` +
        // Not class setGuide: css/remote-a.css hides .setGuide inside #sheet, which would hide every option.
        `<div id="cmdPalList" class="uxPalList">${html}</div>`,
      { key: levelKey, redraw },
    );
    const body = document.getElementById("sheet");
    if (!body) return;
    // Clear any stale onclick left by a previous sheet (e.g. Settings).
    body.onclick = null;
    const input = body.querySelector("#cmdPalIn");
    const listEl = body.querySelector("#cmdPalList");
    const bindItems = (shown) => {
      listEl?.querySelectorAll("[data-cmd-group]")?.forEach((b) =>
        b.addEventListener("click", () => {
          activeGroup = b.getAttribute("data-cmd-group");
          paint("");
        }),
      );
      listEl?.querySelectorAll("[data-cmd-idx]")?.forEach((b) =>
        b.addEventListener("click", () => {
          const idx = Number(b.getAttribute("data-cmd-idx"));
          closeSheet();
          shown[idx]?.run?.();
        }),
      );
    };
    bindItems(list);
    if (!fromRoot) input?.focus();
    input?.addEventListener("input", () => {
      const next = renderBody(input.value);
      if (listEl) listEl.innerHTML = next.html;
      bindItems(next.list);
    });
  };

  paint("");
}

/** Play a subtle WebAudio chime profile when a background turn finishes. */
export function playChimeProfile(profile = "subtle") {
  if (profile === "off" || typeof AudioContext === "undefined") return;
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = profile === "arcade" ? "triangle" : "sine";
    osc.frequency.value = profile === "bell" ? 880 : profile === "arcade" ? 660 : 523.25;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    /* ignore */
  }
}

/**
 * Bots tab Chief-of-Staff Digest panel (OpenBot parity).
 * Displays the cross-bot digest summary and severity-badged recent findings with Refresh / Close.
 */
import { escHtml as esc } from "./bots-tab-form.js";

function severityBadge(sev) {
  if (sev === "error") return '<span class="tag bad">ERROR</span>';
  if (sev === "attention") return '<span class="tag warn">ATTN</span>';
  return '<span class="tag">INFO</span>';
}

function fmtWhen(ts) {
  if (!ts || !Number.isFinite(ts)) return "";
  try {
    return new Date(ts).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function digestPanelHtml({ digest = "", items = [], loading = false } = {}) {
  const head =
    `<div class="ledgerHead">` +
    `<h3>Chief of Staff Digest</h3>` +
    `<div style="display:flex;gap:6px">` +
    `<button type="button" class="botsBtn" data-bt="refreshDigest">Refresh</button>` +
    `<button type="button" class="botsBtn" data-bt="closeDigest">Close</button>` +
    `</div></div>`;
  if (loading) {
    return `<section class="ledgerPanel" aria-label="Chief of Staff digest">${head}<p class="hint">Loading digest…</p></section>`;
  }
  const summaryBlock = digest
    ? `<pre class="digestSummary" data-digest-summary style="white-space:pre-wrap;margin:8px 0 12px;padding:10px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(125,145,235,0.22);font-size:12px;line-height:1.45">${esc(digest)}</pre>`
    : "";
  const list = Array.isArray(items) ? items : [];
  const rows = list.length
    ? list
        .map((f) => {
          const when = fmtWhen(f.ts);
          return (
            `<li class="digestItem" data-digest-row style="display:flex;flex-direction:column;gap:3px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08)">` +
            `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px">` +
            severityBadge(f.severity) +
            `<b>${esc(f.botName || f.botId || "Bot")}</b>` +
            `<span class="hint">${esc(f.origin || "user")}</span>` +
            (when ? `<span class="hint" style="margin-left:auto">${esc(when)}</span>` : "") +
            `</div>` +
            `<div style="font-size:12px;line-height:1.4">${esc(f.summary || "")}</div>` +
            `</li>`
          );
        })
        .join("")
    : "";
  const body = rows
    ? `<ul class="digestList" style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">${rows}</ul>`
    : `<p class="hint" data-digest-empty>No bot findings recorded yet. Run a chat, scheduled bot, or routine to populate this digest.</p>`;
  return `<section class="ledgerPanel" aria-label="Chief of Staff digest">${head}${summaryBlock}${body}</section>`;
}

/** Pure HTML builders for the Live Feed terminal. No DOM access, so node tests can import them. */

export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

export function clock(ms) {
  const d = new Date(Number(ms) || Date.now());
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Verb for the block header, chosen from what the edit did. */
export function editVerb(add, del) {
  if (add && del) return "REWRITE";
  if (add) return "APPEND";
  if (del) return "PURGE";
  return "TOUCH";
}

/** One edit block: header with file and +/- counts, then each changed line in order. */
export function buildEventBlock(ev) {
  const add = Number(ev.add) || 0;
  const del = Number(ev.del) || 0;
  const lines = (ev.lines || [])
    .map((l) => {
      const kind = l.k === "-" ? "del" : "add";
      const sign = l.k === "-" ? "−" : "+";
      const num = l.n == null ? "" : l.n;
      return `<div class="fx-ln ${kind}"><i>${esc(num)}</i><b>${sign}</b><span>${esc(l.s) || "&nbsp;"}</span></div>`;
    })
    .join("");
  const more = Number(ev.more) || 0;
  const tail = more > 0 ? `<div class="fx-more">… ${more} more changed line${more === 1 ? "" : "s"} held in the buffer</div>` : "";
  return (
    `<section class="fx-block" data-id="${esc(ev.id)}">` +
    `<header class="fx-head"><span class="fx-ts">[ ${esc(clock(ev.at))} ]</span>` +
    `<span class="fx-verb">${editVerb(add, del)}</span>` +
    `<span class="fx-file">▸ ${esc(ev.file)}</span>` +
    `<span class="fx-stat"><em class="add">+${add}</em> <em class="del">−${del}</em></span></header>` +
    `<div class="fx-body">${lines}</div>${tail}</section>`
  );
}

/** A thinking or tool line in the stream, e.g. `> 14:02:11 Read · src/a.ts`. */
export function buildStreamLine(text, time = "", tone = "") {
  return `<div class="fx-say ${esc(tone)}"><span class="fx-ts">${esc(time)}</span><span class="fx-txt">${esc(text)}</span></div>`;
}

/** Banner shown before anything has been edited. */
export function buildBanner(busy) {
  const lines = [
    "IRIS//LIVE-FEED  link established",
    "tapping agent I/O … stand by",
    busy ? "agent is typing. every keystroke lands here." : "no keystrokes yet. the wire is quiet.",
  ];
  return `<div class="fx-banner">${lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>`;
}

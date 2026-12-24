// Universal modal viewer for bot workspace files and generated documents (JSON, HTML, MD, CSV, PDF, XLSX, DOCX, images, text).
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

function renderMarkdownHtml(md) {
  const lines = String(md || "").split(/\r?\n/);
  const out = [];
  let inCode = false;
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      out.push(inCode ? "</code></pre>" : "<pre><code>");
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(`${esc(line)}\n`);
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const lvl = h[1].length;
      out.push(`<h${lvl}>${esc(h[2])}</h${lvl}>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      out.push(`<li>${esc(line.replace(/^\s*[-*]\s+/, ""))}</li>`);
      continue;
    }
    const formatted = esc(line)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
    out.push(formatted ? `<p>${formatted}</p>` : "<br>");
  }
  if (inCode) out.push("</code></pre>");
  return out.join("");
}

export function parseCsvLine(line) {
  const cells = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function renderCsvHtml(csv) {
  const rows = String(csv || "")
    .trim()
    .split(/\r?\n/)
    .slice(0, 500)
    .map(parseCsvLine);
  if (!rows.length) return "<p>(empty CSV)</p>";
  return (
    `<div class="bfTableWrap"><table>` +
    rows
      .map((cols, r) => {
        const tag = r === 0 ? "th" : "td";
        return `<tr>${cols.map((c) => `<${tag}>${esc(c)}</${tag}>`).join("")}</tr>`;
      })
      .join("") +
    `</table></div>`
  );
}

function sizeLabel(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/** Opens a full-screen/modal viewer for any bot workspace file or generated document. */
export function openBotFileViewer(file, { onSave = null, doc = document } = {}) {
  doc.querySelector(".bfModal")?.remove();
  const ext = String(file.ext || "").toLowerCase();
  let rawMode = false;

  const modal = doc.createElement("div");
  modal.className = "bfModal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");

  const hasToggle = ["html", "htm", "md", "csv", "xlsx", "docx"].includes(ext) && typeof file.text === "string";

  function bodyHtml() {
    if (ext === "pdf" && file.base64) {
      const src = `data:application/pdf;base64,${file.base64}`;
      const isAndroid = Boolean(globalThis.Capacitor?.isNativePlatform?.() || /Android/i.test(globalThis.navigator?.userAgent || ""));
      if (isAndroid) {
        return (
          `<div class="bfRich" style="text-align:center;padding:24px">` +
          `<p><strong>${esc(file.filename)}</strong> (${sizeLabel(file.bytes)})</p>` +
          `<p class="hint">Inline PDF previews are restricted in Android WebView.</p>` +
          `<a class="opt" href="${src}" data-export-name="${esc(file.filename)}" style="display:inline-block;margin-top:8px;text-decoration:none">⬇ Download / Open PDF</a>` +
          `</div>`
        );
      }
      return `<iframe class="bfFrame" src="${src}" title="${esc(file.filename)}"></iframe>`;
    }
    if (["png", "jpg", "jpeg", "webp", "svg"].includes(ext) && file.base64) {
      const src = `data:${file.mime || "image/png"};base64,${file.base64}`;
      return `<div class="bfImgWrap"><img src="${src}" alt="${esc(file.filename)}" /></div>`;
    }
    if (!rawMode && (ext === "html" || ext === "htm") && typeof file.text === "string") {
      return `<iframe class="bfFrame bfHtmlFrame" sandbox="allow-scripts" srcdoc="${esc(file.text)}" title="${esc(file.filename)}"></iframe>`;
    }
    if (!rawMode && file.htmlPreview) {
      return `<div class="bfRich">${file.htmlPreview}</div>`;
    }
    if (!rawMode && ext === "md" && typeof file.text === "string") {
      return `<div class="bfRich">${renderMarkdownHtml(file.text)}</div>`;
    }
    if (!rawMode && ext === "csv" && typeof file.text === "string") {
      return `<div class="bfRich">${renderCsvHtml(file.text)}</div>`;
    }
    if (ext === "json" && typeof file.text === "string") {
      let pretty = file.text;
      try {
        pretty = JSON.stringify(JSON.parse(file.text), null, 2);
      } catch {
        /* show raw if partial */
      }
      return `<pre class="bfCode">${esc(pretty)}</pre>`;
    }
    if (typeof file.text === "string") {
      return `<pre class="bfCode">${esc(file.text)}</pre>`;
    }
    return `<div class="bfRich"><p>Preview unavailable for <b>${esc(file.filename)}</b> (${sizeLabel(file.bytes)}). Tap <b>Save</b> to download.</p></div>`;
  }

  function paint() {
    modal.innerHTML =
      `<div class="bfHead">` +
      `<div class="bfTitle"><b>${esc(file.filename)}</b><span>${esc(ext.toUpperCase())} · ${sizeLabel(file.bytes)}</span></div>` +
      `<div class="bfAct">` +
      (hasToggle
        ? `<button type="button" class="botsBtn" data-bf="toggle">${rawMode ? "Preview" : "Source"}</button>`
        : "") +
      (onSave ? `<button type="button" class="botsBtn" data-bf="save">Save</button>` : "") +
      `<button type="button" class="botsPrimaryBtn" data-bf="close">Close</button>` +
      `</div></div>` +
      `<div class="bfBody">${bodyHtml()}</div>`;
  }

  const close = () => {
    doc.removeEventListener("keydown", onKey);
    modal.remove();
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") close();
  };
  doc.addEventListener("keydown", onKey);

  modal.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-bf]");
    if (!btn) return;
    const act = btn.dataset.bf;
    if (act === "close") close();
    else if (act === "toggle") {
      rawMode = !rawMode;
      paint();
    } else if (act === "save" && onSave) {
      onSave(file);
    }
  });

  paint();
  doc.body.appendChild(modal);
}

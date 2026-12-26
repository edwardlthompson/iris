// One name format for every export the phone saves: the file's own name, then the local date and time it was made,
// then the extension. Example: iris-chat-main-2026-12-24_08-45-30.md. Each export gets its own name, so a later save
// never overwrites an earlier one. Pure logic; installExportNames names links whose time is only known at click time.
const STAMP_RE = /-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(?:-\d+)?$/;
const COMPOUND_EXT_RE = /\.iris-[a-z-]+\.json$/i;
const EXT_RE = /\.[a-z][a-z0-9]{0,7}$/i;
const UNSAFE = '<>:"/\\|?*';
const MAX_STEM = 120;
const TRAILING_RE = /[\s.-]+$/;
const installed = new WeakSet();

const pad = (n) => String(n).padStart(2, "0");
const safeChar = (c) => (c.charCodeAt(0) < 32 || UNSAFE.includes(c) ? "-" : c);

/** Local date and time as YYYY-MM-DD_HH-mm-ss. No colons, so Windows and Android both accept it. */
export function exportStamp(date = new Date()) {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

/** The name with the stamp before its extension. A name that already carries a stamp comes back unchanged. */
export function exportFileName(name, date = new Date()) {
  const clean = Array.from(String(name ?? "")).map(safeChar).join("");
  const ext = COMPOUND_EXT_RE.exec(clean)?.[0] ?? EXT_RE.exec(clean)?.[0] ?? "";
  const stem = (ext ? clean.slice(0, -ext.length) : clean).replace(TRAILING_RE, "");
  const base = stem || "iris-export";
  if (STAMP_RE.test(base)) return base + ext;
  const cut = Array.from(base).slice(0, MAX_STEM).join("").replace(TRAILING_RE, "") || "iris-export";
  return `${cut}-${exportStamp(date)}${ext}`;
}

/** Names every <a data-export-name> link when it is clicked, so its stamp is the time of that click. */
export function installExportNames(doc, now = () => new Date()) {
  if (!doc || installed.has(doc)) return;
  installed.add(doc);
  doc.addEventListener(
    "click",
    (event) => {
      const link = event?.target?.closest?.("a[data-export-name]");
      if (link) link.setAttribute("download", exportFileName(link.getAttribute("data-export-name"), now()));
    },
    true,
  );
}

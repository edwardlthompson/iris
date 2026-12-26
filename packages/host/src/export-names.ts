// The host's copy of the phone's export naming (apps/phone/www/export-file-name.js): the same stamp, the same
// rules, so a name the host writes matches what the phone would have written. Pure logic, no I/O.
const STAMP_RE = /-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(?:-\d+)?$/;
const COMPOUND_EXT_RE = /\.iris-[a-z-]+\.json$/i;
const EXT_RE = /\.[a-z][a-z0-9]{0,7}$/i;
const UNSAFE = '<>:"/\\|?*';
const MAX_STEM = 120;
const TRAILING_RE = /[\s.-]+$/;

const pad = (n: number): string => String(n).padStart(2, "0");
const safeChar = (c: string): string => (c.charCodeAt(0) < 32 || UNSAFE.includes(c) ? "-" : c);

/** Local date and time as YYYY-MM-DD_HH-mm-ss. No colons, so Windows accepts it. */
export function exportStamp(date: Date = new Date()): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

/** The name with the stamp before its extension. A name that already carries a stamp comes back unchanged. */
export function exportFileName(name: string, date: Date = new Date()): string {
  const clean = Array.from(String(name ?? ""))
    .map(safeChar)
    .join("");
  const ext = COMPOUND_EXT_RE.exec(clean)?.[0] ?? EXT_RE.exec(clean)?.[0] ?? "";
  const stem = (ext ? clean.slice(0, -ext.length) : clean).replace(TRAILING_RE, "");
  const base = stem || "iris-export";
  if (STAMP_RE.test(base)) return base + ext;
  const cut =
    Array.from(base).slice(0, MAX_STEM).join("").replace(TRAILING_RE, "") || "iris-export";
  return `${cut}-${exportStamp(date)}${ext}`;
}

/** The name itself when free, else the first `-2`, `-3`… before the extension, so nothing is overwritten. */
export function uniqueExportName(name: string, exists: (candidate: string) => boolean): string {
  if (!exists(name)) return name;
  const ext = COMPOUND_EXT_RE.exec(name)?.[0] ?? EXT_RE.exec(name)?.[0] ?? "";
  const stem = ext ? name.slice(0, -ext.length) : name;
  for (let n = 2; n < 10_000; n += 1) {
    const candidate = `${stem}-${n}${ext}`;
    if (!exists(candidate)) return candidate;
  }
  return `${stem}-${Date.now()}${ext}`;
}

/**
 * Phone-side error reporting: what gets kept on the phone, what goes to the host, and the GitHub issue an end user
 * can open with the problem already pasted in. Pure functions, so the Node tests can import this file directly.
 * The redaction rules match packages/host/src/error-redact.ts, which follows scripts/lib/privacy_report_sanitize.py.
 */
export const ERROR_LOG_KEY = "iris.errorLog";
export const ERROR_BANNER_SEEN_KEY = "iris.errorBannerSeen";
export const ERROR_LOG_MAX = 20;
export const ISSUE_REPO = "edwardlthompson/iris";

const LIMITS = { message: 1000, stack: 4000, where: 120, version: 60, platform: 120, description: 2000 };
/** Keeps the prefilled GitHub link short enough to open reliably. */
const BODY_MAX = 3000;
const DIAGNOSTICS_MAX = 1500;
const DESCRIPTION_MAX = 1500;
const RECENT_TITLE = "## Recent errors (names and secrets removed)";
const FENCE = "```";

// The same rules, in the same order, as RULES in packages/host/src/error-redact.ts. Keep the two lists identical.
const RULES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "<redacted-secret>"],
  [/\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]+/g, "<redacted-secret>"],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, "<redacted-secret>"],
  [/Bearer\s+\S+/gi, "<redacted-secret>"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "<redacted-secret>"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "<redacted-secret>"],
  [/(?:api[_-]?key|access[_-]?token|token|password|secret|authorization)\s*[:=]\s*\S+/gi, "<redacted-secret>"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<redacted-email>"],
  [/C:\\Users\\[^\\]+\\/gi, "<redacted-home>"],
  [/\/(?:home|Users)\/[^/\s]+\//g, "<redacted-home>/"],
  [/\\\\[^\\\s]+\\[^\\\s]+\\/g, "<redacted-unc>"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<redacted-ip>"],
  [/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi, "<redacted-ip>"],
  [/([?&])(token|key|code|access_token)=[^&\s]+/gi, "$1$2=<redacted-secret>"],
];

/** Redacts one piece of diagnostic text. `home`, when given, is the exact home folder to replace. */
export function redactDiagnostic(text, home = "") {
  let out = String(text ?? "");
  if (home) out = out.split(home).join("<redacted-home>");
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}

function clip(value, max) {
  return redactDiagnostic(value).slice(0, max);
}

/** Builds one entry. `kind`: "error" (caught), "crash" (uncaught), or "report" (sent by the user). Null when empty. */
export function makeErrorEntry({
  message,
  stack = "",
  where = "",
  version = "",
  platform = "",
  kind = "error",
  description = "",
  now = new Date(),
} = {}) {
  const text = clip(message, LIMITS.message).trim();
  if (!text) return null;
  return {
    ts: now.toISOString(),
    kind: kind === "crash" || kind === "report" ? kind : "error",
    message: text,
    stack: clip(stack, LIMITS.stack),
    where: clip(where, LIMITS.where),
    version: clip(version, LIMITS.version),
    platform: clip(platform, LIMITS.platform),
    description: clip(description, LIMITS.description),
  };
}

export function readErrorLog(storage) {
  try {
    const list = JSON.parse(storage.getItem(ERROR_LOG_KEY) || "[]");
    return Array.isArray(list) ? list.filter((e) => e && typeof e.message === "string") : [];
  } catch {
    return [];
  }
}

/** Keeps the newest ERROR_LOG_MAX entries. A storage failure is ignored: reporting must not cause more errors. */
export function saveErrorEntry(storage, entry) {
  const list = readErrorLog(storage);
  if (!entry) return list;
  const next = [...list, entry].slice(-ERROR_LOG_MAX);
  try {
    storage.setItem(ERROR_LOG_KEY, JSON.stringify(next));
  } catch {
    /* storage is full or blocked: keep the entry in memory only */
  }
  return next;
}

/** The newest entry the user has not yet seen in the banner, or null. */
export function pendingBannerEntry(storage, { currentVersion = "", maxAgeMs = 0, now = Date.now() } = {}) {
  const list = readErrorLog(storage);
  const latest = list.at(-1);
  if (!latest || latest.kind === "report") return null;
  if (currentVersion && latest.version && latest.version !== currentVersion) return null;
  if (maxAgeMs > 0) {
    const t = Date.parse(latest.ts || "");
    if (!Number.isFinite(t) || now - t > maxAgeMs) return null;
  }
  const seen = storage.getItem(ERROR_BANNER_SEEN_KEY) || "";
  return latest.ts > seen ? latest : null;
}

export function markBannerSeen(storage, entry) {
  try {
    if (entry?.ts) storage.setItem(ERROR_BANNER_SEEN_KEY, entry.ts);
  } catch {
    /* ignore */
  }
}

/** The GitHub issue title: what the user wrote, else the latest error. Redacted like everything else. */
export function issueTitle(entry, description = "") {
  const words = redactDiagnostic(String(description || entry?.message || "Error"))
    .replace(/\s+/g, " ")
    .trim();
  return `[phone] ${words.slice(0, 90)}`;
}

/**
 * The issue text: what the user wrote, then the newest errors with the first few stack lines. The error block gets
 * whatever room is left under BODY_MAX, so its closing fence is always kept, and a backtick run in a log line cannot
 * close the block early.
 */
export function issueBody({ description = "", entries = [], version = "", platform = "" } = {}) {
  const head = [
    "## What happened",
    redactDiagnostic(description.trim()).slice(0, DESCRIPTION_MAX) ||
      "_Describe what you were doing when this happened._",
    "",
    "## Details",
    `- App: ${version || "unknown"}`,
    `- Platform: ${platform || "unknown"}`,
  ].join("\n");
  const lines = [];
  for (const e of entries.slice(-3).reverse()) {
    lines.push(`${e.ts} ${e.kind} ${e.where || ""}`.trimEnd(), e.message);
    const frames = String(e.stack || "").split("\n").slice(0, 6).join("\n");
    if (frames) lines.push(frames);
    lines.push("");
  }
  // The fixed parts come first; the log text gets only the room that is left.
  const skeleton = [head, "", RECENT_TITLE, FENCE, "", FENCE].join("\n");
  const room = Math.min(DIAGNOSTICS_MAX, BODY_MAX - skeleton.length);
  const diagnostics = lines.join("\n").replace(/`{3,}/g, "'''").slice(0, Math.max(0, room));
  if (!diagnostics.trim()) return head.slice(0, BODY_MAX);
  return [head, "", RECENT_TITLE, FENCE, diagnostics, FENCE].join("\n");
}

/** A prefilled GitHub "new issue" link. It carries no token: the user signs in on GitHub and presses Submit. */
export function issueUrl({ repo = ISSUE_REPO, title, body }) {
  return `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

/**
 * What the report will contain: the issue title and body, and both as one text for copying. The sheet shows this text
 * before the user sends anything, so what it shows is exactly what the GitHub button opens.
 */
export function reportPreview({ description = "", entries = [], version = "", platform = "" } = {}) {
  const title = issueTitle(entries.at(-1) ?? null, description);
  const body = issueBody({ description, entries, version, platform });
  return { title, body, text: `${title}\n\n${body}` };
}

/**
 * Listens for uncaught errors and unhandled promise rejections. Each is redacted and saved, then passed to
 * `onCaptured`. A repeat of the same message within two seconds is dropped, so a loop cannot flood the log.
 * Returns `capture`, so the app can record a caught error the same way.
 */
export function installErrorCapture({
  target,
  storage,
  version = "",
  platform = "",
  onCaptured,
  now = () => new Date(),
}) {
  let last = { text: "", at: 0 };
  const capture = (kind, message, stack = "", where = "") => {
    const entry = makeErrorEntry({ message, stack, where, version, platform, kind, now: now() });
    if (!entry) return null;
    const at = now().getTime();
    if (entry.message === last.text && at - last.at < 2000) return null;
    last = { text: entry.message, at };
    saveErrorEntry(storage, entry);
    onCaptured?.(entry);
    return entry;
  };
  target.addEventListener("error", (event) => {
    const error = event.error;
    const file = String(event.filename || "").split("/").pop() || "";
    const where = file ? `${file}:${event.lineno || 0}` : "";
    capture("crash", event.message || error?.message || "Error", error?.stack || "", where);
  });
  target.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    capture(
      "crash",
      reason?.message || String(reason || "Unhandled promise rejection"),
      reason?.stack || "",
      "promise",
    );
  });
  return capture;
}

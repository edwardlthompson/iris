/**
 * Reads mbox text and single messages (RFC 5322 headers, plain-text bodies). Pure functions, no I/O.
 * Only text/plain is read. HTML-only messages give an empty snippet.
 */

export type MailSummary = {
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  /** The plain text used for matching, capped. Only the snippet is shown to the model. */
  body: string;
};

const SNIPPET_CHARS = 300;
const BODY_CHARS = 20_000;

/** Splits mbox text into one raw message per entry. A "From " line starts a message. */
export function splitMbox(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    if (line.startsWith("From ")) {
      if (current) out.push(current.join("\n"));
      current = [];
      continue;
    }
    if (current) current.push(line);
  }
  if (current) out.push(current.join("\n"));
  return out.filter((m) => m.trim().length > 0);
}

type Headers = Map<string, string>;

function splitHeaderBody(raw: string): { headers: Headers; body: string } {
  const text = raw.replace(/\r\n/g, "\n");
  const sep = text.indexOf("\n\n");
  const headerText = sep === -1 ? text : text.slice(0, sep);
  const body = sep === -1 ? "" : text.slice(sep + 2);
  const headers: Headers = new Map();
  let name = "";
  for (const line of headerText.split("\n")) {
    if (/^[ \t]/.test(line) && name) {
      headers.set(name, `${headers.get(name) ?? ""} ${line.trim()}`);
      continue;
    }
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    name = line.slice(0, idx).trim().toLowerCase();
    if (!headers.has(name)) headers.set(name, line.slice(idx + 1).trim());
  }
  return { headers, body };
}

/** Decodes RFC 2047 encoded words such as =?UTF-8?B?...?= in a header value. */
export function decodeHeaderWords(value: string): string {
  return value.replace(
    /=\?([^?]+)\?([QqBb])\?([^?]*)\?=/g,
    (_m, _cs: string, enc: string, data: string) =>
      enc.toUpperCase() === "B"
        ? Buffer.from(data, "base64").toString("utf8")
        : decodeQuotedPrintable(data.replace(/_/g, " ")),
  );
}

function decodeQuotedPrintable(text: string): string {
  const bytes = Buffer.from(text.replace(/=\r?\n/g, ""), "latin1");
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    const hex = bytes.toString("latin1", i + 1, i + 3);
    if (bytes[i] === 0x3d && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      out.push(parseInt(hex, 16));
      i += 2;
    } else {
      out.push(bytes[i]!);
    }
  }
  return Buffer.from(out).toString("utf8");
}

function decodeBody(body: string, encoding: string): string {
  const enc = encoding.toLowerCase();
  if (enc === "base64") return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  if (enc === "quoted-printable") return decodeQuotedPrintable(body);
  return body;
}

/** The text/plain body, decoded. A multipart message gives its first text/plain part. */
function plainBody(headers: Headers, body: string): string {
  const type = headers.get("content-type") ?? "text/plain";
  const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];
  if (/^multipart\//i.test(type) && boundary) {
    for (const part of body.split(`--${boundary}`).slice(1)) {
      if (part.startsWith("--")) break;
      const { headers: ph, body: pb } = splitHeaderBody(part.replace(/^\n/, ""));
      const ptype = ph.get("content-type") ?? "text/plain";
      if (/^text\/plain/i.test(ptype)) {
        return decodeBody(pb, ph.get("content-transfer-encoding") ?? "");
      }
    }
    return "";
  }
  if (!/^text\/plain/i.test(type)) return "";
  return decodeBody(body, headers.get("content-transfer-encoding") ?? "");
}

/** Reads the summary of one raw message. Missing headers come back as empty text. */
export function parseMessage(raw: string): MailSummary {
  const { headers, body } = splitHeaderBody(raw);
  const text = plainBody(headers, body).replace(/\s+/g, " ").trim();
  const header = (name: string) => decodeHeaderWords(headers.get(name) ?? "");
  return {
    subject: header("subject"),
    from: header("from"),
    to: header("to"),
    date: header("date"),
    snippet: text.slice(0, SNIPPET_CHARS),
    body: text.slice(0, BODY_CHARS),
  };
}

/** True when any word of the query appears, ignoring case, in the subject, sender, recipient or body. */
export function matchesMailQuery(msg: MailSummary, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${msg.subject}\n${msg.from}\n${msg.to}\n${msg.body}`.toLowerCase();
  return words.some((w) => hay.includes(w));
}

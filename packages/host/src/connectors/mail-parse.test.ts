import { describe, expect, it } from "vitest";
import { decodeHeaderWords, matchesMailQuery, parseMessage, splitMbox } from "./mail-parse.js";

const MBOX = [
  "From MAILER-DAEMON Mon Dec  7 09:00:00 2026",
  "From: Ana <ana@example.com>",
  "To: edward@example.com",
  "Subject: Invoice March",
  "Date: Mon, 7 Dec 2026 09:00:00 +0000",
  "",
  "The invoice is attached.",
  "",
  "From MAILER-DAEMON Tue Dec  8 10:00:00 2026",
  "From: Ben <ben@example.com>",
  "Subject: Lunch",
  "Date: Tue, 8 Dec 2026 10:00:00 +0000",
  "",
  "Lunch on Friday?",
  "",
].join("\n");

describe("splitMbox", () => {
  it("splits on From lines at the start of a line", () => {
    const parts = splitMbox(MBOX);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("Invoice March");
    expect(parts[1]).toContain("Lunch on Friday?");
  });

  it("does not split on a body line that only mentions From", () => {
    const parts = splitMbox("From a Mon\nSubject: x\n\nSent from my phone\n");
    expect(parts).toHaveLength(1);
  });
});

describe("parseMessage", () => {
  it("reads subject, sender, recipient, date and a snippet", () => {
    const msg = parseMessage(splitMbox(MBOX)[0]!);
    expect(msg.subject).toBe("Invoice March");
    expect(msg.from).toBe("Ana <ana@example.com>");
    expect(msg.to).toBe("edward@example.com");
    expect(msg.snippet).toBe("The invoice is attached.");
  });

  it("decodes quoted-printable and base64 bodies", () => {
    const qp = parseMessage(
      "Subject: q\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: quoted-printable\n\ncaf=C3=A9 au lait\n",
    );
    expect(qp.snippet).toBe("café au lait");
    const b64 = parseMessage(
      "Subject: b\nContent-Type: text/plain\nContent-Transfer-Encoding: base64\n\nSGVsbG8gd29ybGQ=\n",
    );
    expect(b64.snippet).toBe("Hello world");
  });

  it("takes the plain text part of a multipart message", () => {
    const raw = [
      "Subject: multi",
      'Content-Type: multipart/alternative; boundary="XX"',
      "",
      "--XX",
      "Content-Type: text/html",
      "",
      "<p>html only</p>",
      "--XX",
      "Content-Type: text/plain",
      "",
      "plain words here",
      "--XX--",
      "",
    ].join("\n");
    expect(parseMessage(raw).snippet).toBe("plain words here");
  });

  it("decodes encoded-word subjects", () => {
    expect(decodeHeaderWords("=?UTF-8?B?Q2Fmw6k=?=")).toBe("Café");
    expect(decodeHeaderWords("=?UTF-8?Q?Caf=C3=A9_menu?=")).toBe("Café menu");
  });

  it("unfolds continued header lines", () => {
    const msg = parseMessage("Subject: part one\n  part two\n\nbody\n");
    expect(msg.subject).toBe("part one part two");
  });
});

describe("matchesMailQuery", () => {
  it("matches any word of the query in subject, sender, recipient or body, ignoring case", () => {
    const msg = parseMessage(splitMbox(MBOX)[0]!);
    expect(matchesMailQuery(msg, "INVOICE")).toBe(true);
    expect(matchesMailQuery(msg, "ana@example")).toBe(true);
    expect(matchesMailQuery(msg, "lunch")).toBe(false);
  });

  it("matches everything when the query is empty", () => {
    expect(matchesMailQuery(parseMessage("Subject: a\n\nb\n"), "  ")).toBe(true);
  });
});

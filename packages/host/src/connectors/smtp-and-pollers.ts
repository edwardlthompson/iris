import { connect as tlsConnect } from "node:tls";
import { pushRoutineEvent } from "../triggers/webhook-server.js";

export interface SmtpConfig {
  host: string;
  port?: number;
  user: string;
  pass: string;
  from: string;
}

/** Formats an SMTP RFC 5322 message payload with dot-stuffing (B-009 SMTP, #136). */
export function buildSmtpMimePayload(opts: {
  from: string;
  to: string;
  subject: string;
  body: string;
}): string {
  const safeBody = opts.body.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
  return [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    safeBody,
  ].join("\r\n");
}

/** Minimal zero-dependency SMTPS (port 465) sender for approval-gated mail sending (#136). */
export async function sendSmtpMail(
  cfg: SmtpConfig,
  msg: { to: string; subject: string; body: string },
): Promise<{ ok: true }> {
  const port = cfg.port ?? 465;
  const authPlain = Buffer.from(`\0${cfg.user}\0${cfg.pass}`, "utf8").toString("base64");
  const payload = buildSmtpMimePayload({ from: cfg.from, ...msg });
  await new Promise<void>((resolve, reject) => {
    const socket = tlsConnect({ host: cfg.host, port, servername: cfg.host });
    socket.setTimeout(15_000, () => {
      socket.destroy();
      reject(new Error("SMTP timeout"));
    });
    const steps = [
      "EHLO iris.local",
      `AUTH PLAIN ${authPlain}`,
      `MAIL FROM:<${cfg.from}>`,
      `RCPT TO:<${msg.to}>`,
      "DATA",
      `${payload}\r\n.`,
      "QUIT",
    ];
    let idx = 0;
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      if (!/(?:^|\r\n)\d{3} /.test(buf)) return;
      const codeMatch = buf.match(/(\d{3}) [^\r\n]*(?:\r\n)?$/);
      const code = Number(codeMatch?.[1] ?? 0);
      buf = "";
      if (code >= 400) {
        socket.destroy();
        reject(new Error(`SMTP rejected step ${idx} with ${code}`));
        return;
      }
      if (idx >= steps.length) {
        socket.end();
        resolve();
        return;
      }
      const line = steps[idx++]!;
      socket.write(`${line}\r\n`);
    });
    socket.on("error", reject);
  });
  return { ok: true };
}

/**
 * Live background poller feeding new email, Slack & Linear items into `pushRoutineEvent` (C-005, #136).
 */
export async function pollExternalRoutineSources(opts: {
  email?: () => Promise<string[]>;
  slack?: () => Promise<string[]>;
  linear?: () => Promise<string[]>;
}): Promise<{ pushed: number }> {
  let pushed = 0;
  // Slack and Linear items are "tracker" events tagged with their source (GAP-05), so a tracker routine can take them.
  for (const [kind, tag, fn] of [
    ["email", undefined, opts.email],
    ["tracker", "slack", opts.slack],
    ["tracker", "linear", opts.linear],
  ] as const) {
    if (!fn) continue;
    try {
      const items = await fn();
      for (const detail of items) {
        if (detail.trim()) {
          pushRoutineEvent(kind, detail, tag ? { tag } : {});
          pushed += 1;
        }
      }
    } catch {
      /* individual poll failure never stops sibling pollers */
    }
  }
  return { pushed };
}

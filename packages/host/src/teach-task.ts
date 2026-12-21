export interface RecordedBrowserStep {
  action: "navigate" | "click" | "fill" | "extract" | "secure_fill";
  url?: string;
  selector?: string;
  text?: string;
  field?: "username" | "password" | "token";
  at: number;
}

const recordings = new Map<string, { title: string; steps: RecordedBrowserStep[] }>();

const SENSITIVE_SEL_RE = /pass|pwd|secret|token|otp|2fa|cvv/i;

/** Start a browser Teach-a-Task recording session (B-020). */
export function startTaskRecording(sessionId: string, title = "Recorded Task"): void {
  recordings.set(sessionId, { title: title.trim() || "Recorded Task", steps: [] });
}

/** Append one browser step, automatically masking sensitive inputs as `secure_fill` (B-020). */
export function recordTaskStep(
  sessionId: string,
  step: Omit<RecordedBrowserStep, "at">,
): RecordedBrowserStep[] {
  let rec = recordings.get(sessionId);
  if (!rec) {
    rec = { title: "Recorded Task", steps: [] };
    recordings.set(sessionId, rec);
  }
  const isSensitive = step.action === "fill" && SENSITIVE_SEL_RE.test(step.selector || "");
  const clean: RecordedBrowserStep = isSensitive
    ? {
        action: "secure_fill",
        ...(step.selector ? { selector: step.selector } : {}),
        field: /token|otp|2fa/i.test(step.selector || "") ? "token" : "password",
        at: Date.now(),
      }
    : { ...step, at: Date.now() };
  rec.steps.push(clean);
  if (rec.steps.length > 100) rec.steps.shift();
  return [...rec.steps];
}

/** Finish recording and generate a reusable `SKILL.md` draft from demonstrated browser steps (B-020). */
export function finishTaskRecording(sessionId: string): { slug: string; skillMd: string } | null {
  const rec = recordings.get(sessionId);
  if (!rec) return null;
  recordings.delete(sessionId);
  const slug =
    rec.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "recorded-task";
  const lines = rec.steps.map((s, i) => {
    if (s.action === "navigate")
      return `${i + 1}. \`browser_action\` navigate to \`${s.url || ""}\``;
    if (s.action === "click") return `${i + 1}. \`browser_action\` click \`${s.selector || ""}\``;
    if (s.action === "secure_fill") {
      return `${i + 1}. \`browser_action\` secure_fill \`${s.selector || ""}\` using vaulted field \`${s.field || "password"}\` (never ask for or print the secret)`;
    }
    if (s.action === "fill") {
      return `${i + 1}. \`browser_action\` fill \`${s.selector || ""}\` with \`${(s.text || "").slice(0, 80)}\``;
    }
    return `${i + 1}. \`browser_action\` extract \`${s.selector || "body"}\``;
  });
  const skillMd = [
    "---",
    `name: ${rec.title}`,
    `description: Replay the recorded browser workflow "${rec.title}" (${rec.steps.length} steps).`,
    "---",
    "",
    `# ${rec.title}`,
    "",
    "Follow these recorded browser steps in order. Pause for human takeover on CAPTCHAs or 2FA:",
    "",
    ...(lines.length ? lines : ["1. (No steps recorded yet.)"]),
    "",
  ].join("\n");
  return { slug, skillMd };
}
